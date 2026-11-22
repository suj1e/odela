// Package chat is the Wave 0 chat pane. One consumer goroutine started with
// the pane drains the core client's event stream, so streaming updates do not
// depend on a repaint; each event asks the app for a frame. Tools and UI
// requests are shown too, and composing is wired to the client.
package chat

import (
	"context"
	"fmt"
	"math"
	"strings"
	"sync"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/editor"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/i18n"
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
	history        []string
	historyIndex   int
	historyDraft   string
	lastEscape     time.Time
	prediction     string
	predictionText string
	predictSeq     uint64
	entries        []entry
	streamText     int
	streamThinking int
	turnActive     bool
	lastSeq        int

	meta        Meta
	invalidate  func()
	alert       func(Alert)
	status      func(Status)
	onTitle     func(string)
	onApproval  func(string)
	onOpenFile  func(string)
	onOpenURL   func(string)
	onActivity  func()
	autoApprove bool
	stop        chan struct{}
	done        chan struct{}
	stopOnce    sync.Once

	pending        []protocol.UiRequest
	uiDraft        map[string]*string
	uiSent         map[string]bool
	uiPicked       map[string]map[string]bool
	uiFormText     map[string]map[string]*string
	uiFormCheck    map[string]*bool
	uiFormError    map[string]string
	todos          []todoPhase
	todoOpen       bool
	subagents      map[string]protocol.Subagent
	images         []promptImage
	commands       []protocol.SlashCommand
	slashIndex     int
	slashDismissed bool
	slashScroll    bool
	toolImages     map[string][]*ui.Bitmap
	toolDiffs      map[string]*editor.DiffState
	diffOpen       map[string]*bool
	diffPath       map[string]string
	diffWrite      map[string]bool
	abortSent      bool
	nextCommand    int

	height      *float32
	localHeight float32
	chooseFile  func() (string, error)
	modelOpen   bool
	modelDraft  string
	scroll      ui.ScrollState
	scrollTo    int
	follow      bool
	scrollEnd   bool
	activeTick  int
	sparseTicks bool
}

// Status is the live turn phase the sidebar groups sessions by.
type Status int

const (
	StatusWorking Status = iota
	StatusBlocked
	StatusDone
	StatusIdle
)

// AlertKind identifies the desktop alert a chat event should raise.
type AlertKind int

const (
	AlertTurnComplete AlertKind = iota
	AlertApprovalNeeded
	AlertBackgroundFailure
)

// Alert is one event the app may turn into a desktop notification. Chat owns
// event delivery, so it exposes intent rather than importing MyGo.
type Alert struct {
	Kind   AlertKind
	Detail string
}

// SetAlertHandler installs the callback used for turn and approval alerts.
func (p *Pane) SetAlertHandler(fn func(Alert)) {
	p.mu.Lock()
	p.alert = fn
	p.mu.Unlock()
}

// SetStatusHandler installs the callback used for the live session state.
func (p *Pane) SetStatusHandler(fn func(Status)) {
	p.mu.Lock()
	p.status = fn
	p.mu.Unlock()
}

// SetTitleHandler installs the callback used for the first user prompt's
// provisional session title.
func (p *Pane) SetTitleHandler(fn func(string)) {
	p.mu.Lock()
	p.onTitle = fn
	p.mu.Unlock()
}

// SetAutoApprove answers approval requests affirmatively without showing the
// card. It is used as a safety net for an already yolo-configured session.
func (p *Pane) SetAutoApprove(on bool) {
	p.mu.Lock()
	p.autoApprove = on
	var pending []protocol.UiRequest
	if on {
		pending = append(pending, p.pending...)
	}
	p.mu.Unlock()
	if !on {
		return
	}
	for _, req := range pending {
		p.autoApproveRequest(req)
	}
}

func (p *Pane) autoApproveEnabled() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.autoApprove
}

func (p *Pane) notifyTitle(title string) {
	p.mu.Lock()
	fn := p.onTitle
	p.mu.Unlock()
	if fn != nil {
		fn(title)
	}
}

func (p *Pane) notifyStatus(status Status) {
	p.mu.Lock()
	fn := p.status
	p.mu.Unlock()
	if fn != nil {
		fn(status)
	}
}

// Meta is the environment line under the composer. It comes from the
// workspace and core's snapshot; empty fields fall back to neutral labels.
type Meta struct {
	Folder         string
	Branch         string
	Model          string
	Thinking       string
	Harness        string
	ApprovalMode   string
	ContextTokens  int
	ContextWindow  int
	ContextPercent float32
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
	kind        entryKind
	text        string
	toolID      string
	toolName    string
	toolStatus  string
	toolInput   map[string]interface{}
	toolResult  map[string]interface{}
	toolPartial map[string]interface{}
	detail      string
	at          time.Time
	// expanded is used by thinking and tool rows. Thinking starts
	// collapsed and collapses again when its stream finishes.
	expanded bool
	// folded hides a tool card's body entirely, leaving only its header.
	folded bool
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
		uiFormText:     make(map[string]map[string]*string),
		uiFormCheck:    make(map[string]*bool),
		uiFormError:    make(map[string]string),
		todos:          nil,
		subagents:      make(map[string]protocol.Subagent),
		toolImages:     make(map[string][]*ui.Bitmap),
		toolDiffs:      make(map[string]*editor.DiffState),
		diffOpen:       make(map[string]*bool),
		diffPath:       make(map[string]string),
		diffWrite:      make(map[string]bool),
		localHeight:    38,
		scrollTo:       -1,
		follow:         true,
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

// SetSession switches the pane to another core session. It clears the old
// transcript and pending cards so the consumer cannot mix two sessions.
func (p *Pane) SetSession(id string) {
	p.mu.Lock()
	p.sessionID = id
	p.entries = nil
	p.streamText, p.streamThinking = -1, -1
	p.turnActive = false
	p.abortSent = false
	p.lastSeq = 0
	p.todos = nil
	p.todoOpen = false
	p.images = nil
	p.subagents = make(map[string]protocol.Subagent)
	p.toolImages = make(map[string][]*ui.Bitmap)
	p.toolDiffs = make(map[string]*editor.DiffState)
	p.diffOpen = make(map[string]*bool)
	p.diffPath = make(map[string]string)
	p.diffWrite = make(map[string]bool)
	p.resetRequestsLocked(nil)
	p.mu.Unlock()
	p.notifyActivity()
	p.requestFrame()
}

// SetComposerHeight binds the composer height to shell state.
func (p *Pane) SetComposerHeight(height *float32) {
	p.mu.Lock()
	p.height = height
	p.mu.Unlock()
}

func (p *Pane) composerHeight() float32 {
	if p.height != nil && *p.height > 0 {
		return *p.height
	}
	if p.localHeight <= 0 {
		return 54
	}
	return p.localHeight
}

func (p *Pane) setComposerHeight(h float32) {
	h = minf(maxf(h, 30), 420)
	if p.height != nil {
		*p.height = h
		return
	}
	p.localHeight = h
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
	scrollTo := p.scrollTo
	follow := p.follow
	pendingEnd := p.scrollEnd
	p.mu.Unlock()
	if p.scroll.MaxY > 0 {
		if p.scroll.Y < p.scroll.MaxY-8 {
			follow = false
		} else {
			follow = true
		}
	}
	if scrollTo >= 0 {
		// An explicit minimap jump owns this frame; do not pull the view
		// back to the end before ScrollIntoView runs.
		follow = false
	}
	if pendingEnd {
		follow = true
		p.scrollEnd = false
	}
	if follow {
		p.scroll.Y = math.MaxFloat32
	}
	p.follow = follow
	showJump := !follow && p.scroll.MaxY > 0
	now := c.Now()
	height := p.composerHeight()

	var ticks []userTick
	var scrollEl ui.Element
	ui.Column(c).Fill().Children(func() {
		ui.Row(c).Grow(1).FillWidth().Children(func() {
			scroll := ui.Scroll(c).Grow(1).FillHeight().TrackScroll(&p.scroll).Scrollbars(false).
				Draw(func(_ *ui.Painter, _ ui.Rect) { p.noteScroll(c) }).
				Children(func() {
					ui.Row(c).FillWidth().Justify(ui.Center).Children(func() {
						ui.Column(c).WidthPercent(100).MaxWidth(820).Padding(24, 26, 10, 26).
							Gap(16).Children(func() {
							if len(entries) == 0 && !active && len(pending) == 0 {
								p.emptyState(c, meta)
								return
							}
							for i, e := range entries {
								if e.text == "" && e.kind != entryTool {
									continue
								}
								if e.kind == entryUser {
									el := userBubble(c, e)
									ticks = append(ticks, userTick{
										index: i, preview: firstLine(e.text), el: el,
									})
									if scrollTo == i {
										el.ScrollIntoView(ui.ScrollIntoViewOptions{Block: ui.ScrollStart})
										scrollTo = -1
									}
									continue
								}
								p.transcriptEntry(c, i, e, now)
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
			scrollEl = scroll
			p.minimap(c, ticks, scroll)
		})
		p.composer(c, meta, active, aborted, height)
		if showJump {
			p.jumpButton(c, scrollEl)
		}
	})
	if p.scrollTo >= 0 {
		p.mu.Lock()
		p.scrollTo = -1
		p.mu.Unlock()
	}
}

// sendText is the one send path for Enter and the button. It ignores an
// empty or whitespace-only draft and clears the draft it sent on success.
func (p *Pane) sendText(text string) bool {
	text = strings.TrimSpace(text)
	images := p.promptImages()
	if text == "" && len(images) == 0 {
		return false
	}
	cmd, err := client.PromptWithImages(p.sessionID, text, images)
	if err == nil {
		p.mu.Lock()
		client := p.client
		p.mu.Unlock()
		if client == nil {
			err = fmt.Errorf("core 未连接")
		} else {
			ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			err = client.Send(ctx, cmd)
			cancel()
		}
	}
	p.mu.Lock()
	if err != nil {
		p.addEntry(entry{kind: entryError, text: fmt.Sprintf("发送失败：%v", err), at: time.Now()})
		p.mu.Unlock()
		p.notifyStatus(StatusIdle)
		p.requestFrame()
		return false
	}
	if strings.TrimSpace(p.prompt) == text {
		p.prompt = ""
	}
	p.images = nil
	if text != "" && (len(p.history) == 0 || p.history[len(p.history)-1] != text) {
		p.history = append(p.history, text)
	}
	p.historyIndex = len(p.history)
	p.historyDraft = ""
	p.prediction = ""
	p.predictionText = ""
	p.follow = true
	p.scrollEnd = true
	p.mu.Unlock()
	if text == "" {
		text = i18n.L("图片")
	}
	p.notifyTitle(text)
	p.notifyStatus(StatusWorking)
	p.requestFrame()
	return true
}

// consume drains events for the pane's whole life. Every event requests a
// frame after its state change, so streaming does not wait for another click.
// historyStep moves through sent-message history with Up/Down.

// consume drains events for the pane's whole life. Every event requests a
// frame after its state change, so streaming does not wait for another click.

var _ shell.Pane = (*Pane)(nil)
