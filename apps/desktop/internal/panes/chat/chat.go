// Package chat is the Wave 0 chat pane. One consumer goroutine started with
// the pane drains the core client's event stream, so streaming updates do not
// depend on a repaint; each event asks the app for a frame. Tools and UI
// requests are shown too, and composing is wired to the client.
package chat

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// Pane is the built-in chat surface.
type Pane struct {
	mu sync.Mutex

	client    client.CoreClient
	id        string
	title     string
	sessionID string

	prompt         string
	entries        []entry
	streamText     int
	streamThinking int
	turnActive     bool
	lastSeq        int

	meta       Meta
	invalidate func()
	stop       chan struct{}
	done       chan struct{}
	stopOnce   sync.Once

	pending     []protocol.UiRequest
	uiDraft     map[string]*string
	uiSent      map[string]bool
	uiPicked    map[string]map[string]bool
	abortSent   bool
	nextCommand int
}

// Meta is the environment line under the composer. It comes from the
// workspace and core's snapshot; empty fields fall back to neutral labels.
type Meta struct {
	Folder   string
	Branch   string
	Model    string
	Thinking string
}

type entryKind int

const (
	entryUser entryKind = iota
	entryAssistant
	entryThinking
	entryTool
	entryError
	entryNotice
	entryResolved
)

// entry is one row of the transcript. System and turn-status events never
// become entries; they drive turnActive and the single running line instead.
type entry struct {
	kind       entryKind
	text       string
	toolID     string
	toolName   string
	toolStatus string
	detail     string
	at         time.Time
}

// New returns a chat pane bound to c and sessionID.
func New(c client.CoreClient, sessionID string) *Pane {
	p := &Pane{
		client:         c,
		id:             "chat",
		title:          "聊天",
		sessionID:      sessionID,
		streamText:     -1,
		streamThinking: -1,
		meta:           Meta{Folder: "odela"},
		stop:           make(chan struct{}),
		done:           make(chan struct{}),
		uiDraft:        make(map[string]*string),
		uiSent:         make(map[string]bool),
		uiPicked:       make(map[string]map[string]bool),
	}
	go p.consume()
	return p
}

// SetInvalidate sets the frame request the consumer makes after each event.
// It is safe to call before or after the consumer starts.
func (p *Pane) SetInvalidate(fn func()) {
	p.mu.Lock()
	p.invalidate = fn
	p.mu.Unlock()
}

// Close stops the event consumer. The pane stays usable for its final state;
// the client's channel is left to core.
func (p *Pane) Close() error {
	p.stopOnce.Do(func() { close(p.stop) })
	<-p.done
	return nil
}

// SetMeta updates the composer's environment line.
func (p *Pane) SetMeta(m Meta) {
	p.mu.Lock()
	p.meta = m
	p.mu.Unlock()
}

// ID implements shell.Pane.
func (p *Pane) ID() string { return p.id }

// Kind implements shell.Pane.
func (p *Pane) Kind() protocol.PaneKind { return protocol.PaneKindChat }

// Title implements shell.Pane.
func (p *Pane) Title() string { return p.title }

// View implements shell.Pane. The shell draws the chat header; this is the
// transcript and composer, deliberately not a card.
func (p *Pane) View(c *ui.Context) {
	p.mu.Lock()
	entries := append([]entry(nil), p.entries...)
	meta := p.meta
	active := p.turnActive
	aborted := p.abortSent
	pending := append([]protocol.UiRequest(nil), p.pending...)
	p.mu.Unlock()
	now := c.Now()

	ui.Column(c).Fill().Children(func() {
		ui.Scroll(c).Grow(1).FillWidth().Children(func() {
			ui.Row(c).FillWidth().Justify(ui.Center).Children(func() {
				ui.Column(c).WidthPercent(100).MaxWidth(820).Padding(24, 26, 10, 26).
					Gap(16).Children(func() {
					if len(entries) == 0 && !active && len(pending) == 0 {
						emptyState(c)
						return
					}
					for _, e := range entries {
						if e.text == "" && e.kind != entryTool {
							continue
						}
						transcriptEntry(c, e, now)
					}
					for _, req := range pending {
						p.requestCard(c, req)
					}
					if active {
						runningLine(c)
					}
				})
			})
		})
		p.composer(c, meta, active, aborted)
	})
}

func (p *Pane) send(c *ui.Context) {
	p.mu.Lock()
	text := p.prompt
	p.mu.Unlock()
	if text == "" {
		return
	}
	cmd, err := client.Prompt(p.sessionID, text)
	if err == nil {
		err = p.client.Send(context.Background(), cmd)
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if err != nil {
		p.addEntry(entry{kind: entryError, text: fmt.Sprintf("发送失败：%v", err), at: time.Now()})
		return
	}
	p.prompt = ""
	c.Invalidate()
}

// consume drains events for the pane's whole life. Every event requests a
// frame after its state change, so streaming does not wait for another click.
func (p *Pane) consume() {
	defer close(p.done)
	if p.client == nil {
		return
	}
	events := p.client.Events()
	for {
		select {
		case <-p.stop:
			return
		case ev, ok := <-events:
			if !ok {
				return
			}
			p.mu.Lock()
			p.apply(ev)
			p.mu.Unlock()
			p.requestFrame()
		}
	}
}

func (p *Pane) requestFrame() {
	p.mu.Lock()
	fn := p.invalidate
	p.mu.Unlock()
	if fn != nil {
		fn()
	}
}

// apply mutates the transcript. The caller holds p.mu.
func (p *Pane) apply(ev protocol.Event) {
	kind, err := ev.Discriminator()
	if err != nil {
		return
	}
	switch kind {
	case string(protocol.EventTypeTurnStarted):
		if e, err := ev.AsEventTurnStarted(); err == nil {
			p.lastSeq = e.Seq
			p.turnActive = true
			p.abortSent = false
		}
	case string(protocol.EventTypeMessageDelta):
		e, err := ev.AsEventMessageDelta()
		if err != nil {
			return
		}
		p.lastSeq = e.Seq
		if e.Part == protocol.MessageDeltaPartThinking {
			p.streamEntry(entryThinking, &p.streamThinking).text += e.Delta
		} else {
			p.streamEntry(entryAssistant, &p.streamText).text += e.Delta
		}
	case string(protocol.EventTypeMessageCompleted):
		e, err := ev.AsEventMessageCompleted()
		if err != nil {
			return
		}
		p.lastSeq = e.Seq
		text, thinking := messageParts(e.Message)
		switch e.Message.Role {
		case protocol.MessageRoleUser:
			if text != "" {
				p.addEntry(entry{kind: entryUser, text: text, at: e.Message.CreatedAt})
			}
		case protocol.MessageRoleAssistant:
			// The completed message is authoritative: replace the streamed
			// blocks in place rather than appending a second copy.
			p.finishStream(&p.streamThinking, entryThinking, thinking, e.Message.CreatedAt)
			p.finishStream(&p.streamText, entryAssistant, text, e.Message.CreatedAt)
			p.streamThinking, p.streamText = -1, -1
		}
	case string(protocol.EventTypeToolStarted):
		if e, err := ev.AsEventToolStarted(); err == nil {
			p.lastSeq = e.Seq
			p.applyTool(e.Tool)
		}
	case string(protocol.EventTypeToolUpdated):
		if e, err := ev.AsEventToolUpdated(); err == nil {
			p.lastSeq = e.Seq
			p.applyTool(e.Tool)
		}
	case string(protocol.EventTypeToolCompleted):
		if e, err := ev.AsEventToolCompleted(); err == nil {
			p.lastSeq = e.Seq
			p.applyTool(e.Tool)
		}
	case string(protocol.EventTypeUiRequested):
		if e, err := ev.AsEventUiRequested(); err == nil {
			p.lastSeq = e.Seq
			p.upsertRequestLocked(e.Request)
		}
	case string(protocol.EventTypeUiResolved):
		if e, err := ev.AsEventUiResolved(); err == nil {
			p.lastSeq = e.Seq
			title := p.removeRequestLocked(e.RequestId)
			p.addEntry(entry{
				kind: entryResolved,
				text: resolutionLine(title, e.Resolution, e.Answer),
				at:   time.Now(),
			})
		}
	case string(protocol.EventTypeTurnSettled):
		if e, err := ev.AsEventTurnSettled(); err == nil {
			p.lastSeq = e.Seq
			p.turnActive = false
			p.abortSent = false
			if e.Status == protocol.TurnStatusFailed && e.Error != nil {
				p.addEntry(entry{kind: entryError, text: e.Error.Message, at: time.Now()})
			}
		}
	case string(protocol.EventTypeError):
		if e, err := ev.AsEventError(); err == nil {
			p.lastSeq = e.Seq
			p.addEntry(entry{kind: entryError, text: e.Error.Message, at: time.Now()})
		}
	}
}

// streamEntry returns the block a delta grows, creating it the first time.
func (p *Pane) streamEntry(kind entryKind, idx *int) *entry {
	if *idx < 0 || *idx >= len(p.entries) || p.entries[*idx].kind != kind {
		p.addEntry(entry{kind: kind, at: time.Now()})
		*idx = len(p.entries) - 1
	}
	return &p.entries[*idx]
}

// finishStream replaces a streamed block with the completed message's text.
func (p *Pane) finishStream(idx *int, kind entryKind, text string, at time.Time) {
	if *idx >= 0 && *idx < len(p.entries) {
		if strings.TrimSpace(text) == "" {
			p.entries[*idx].text = ""
			return
		}
		p.entries[*idx] = entry{kind: kind, text: text, at: at}
		return
	}
	if strings.TrimSpace(text) != "" {
		p.addEntry(entry{kind: kind, text: text, at: at})
	}
}

// applyTool creates or updates one compact tool row, never a "开始" line.
func (p *Pane) applyTool(tool protocol.Tool) {
	at := tool.StartedAt
	if tool.CompletedAt != nil {
		at = *tool.CompletedAt
	}
	detail := ""
	if tool.Error != nil {
		detail = tool.Error.Message
	}
	for i := len(p.entries) - 1; i >= 0; i-- {
		if p.entries[i].kind == entryTool && p.entries[i].toolID == tool.Id {
			p.entries[i].toolName = tool.Name
			p.entries[i].toolStatus = string(tool.Status)
			p.entries[i].detail = detail
			p.entries[i].at = at
			return
		}
	}
	p.addEntry(entry{
		kind:       entryTool,
		toolID:     tool.Id,
		toolName:   tool.Name,
		toolStatus: string(tool.Status),
		detail:     detail,
		at:         at,
	})
}

// addEntry appends one row and keeps the transcript bounded. It adjusts the
// streaming indices when the oldest rows are dropped.
func (p *Pane) addEntry(e entry) {
	// Empty rows stay in the list while streaming and are skipped when
	// drawn; trimming an empty row would invalidate the caller's index.
	p.entries = append(p.entries, e)
	if len(p.entries) <= 200 {
		return
	}
	drop := len(p.entries) - 200
	p.entries = append([]entry(nil), p.entries[drop:]...)
	if p.streamText >= 0 {
		p.streamText -= drop
	}
	if p.streamThinking >= 0 {
		p.streamThinking -= drop
	}
}

func messageParts(m protocol.Message) (text, thinking string) {
	var texts, thoughts []string
	for _, part := range m.Parts {
		if part.Text == nil {
			continue
		}
		switch part.Type {
		case protocol.MessagePartTypeText:
			texts = append(texts, *part.Text)
		case protocol.MessagePartTypeThinking:
			thoughts = append(thoughts, *part.Text)
		}
	}
	return strings.Join(texts, "\n"), strings.Join(thoughts, "\n")
}

var _ shell.Pane = (*Pane)(nil)
