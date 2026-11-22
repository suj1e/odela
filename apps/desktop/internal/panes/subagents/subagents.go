package subagents

import (
	"context"
	"strings"
	"sync"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/activity"
	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Source supplies the latest task-agent snapshot.
type Source interface {
	Subagents() []activity.Subagent
}

// TranscriptReader reads one child transcript page from core.
type TranscriptReader interface {
	SubagentMessages(context.Context, string, int) (client.SubagentTranscript, error)
}

// Pane lists subagent rows and shows the selected child transcript.
type Pane struct {
	source Source
	reader TranscriptReader
	id     string

	mu         sync.Mutex
	selected   string
	messages   []protocol.Message
	loading    bool
	err        string
	invalidate func()
}

// New returns a subagents pane reading source.
func New(source Source, reader TranscriptReader) *Pane {
	return &Pane{source: source, reader: reader, id: "subagents"}
}

func (p *Pane) ID() string              { return p.id }
func (p *Pane) Kind() protocol.PaneKind { return protocol.PaneKindSubagents }
func (p *Pane) Title() string           { return "Subagents" }

// SetInvalidate installs the callback used when a transcript load finishes.
func (p *Pane) SetInvalidate(fn func()) {
	p.mu.Lock()
	p.invalidate = fn
	p.mu.Unlock()
}

func (p *Pane) View(c *ui.Context) { p.Content(c) }

func (p *Pane) Content(c *ui.Context) {
	p.mu.Lock()
	selected, messages, loading, errText := p.selected, append([]protocol.Message(nil), p.messages...), p.loading, p.err
	p.mu.Unlock()
	theme := c.Theme()
	agents := p.source.Subagents()
	ui.Column(c).Fill().Padding(8).Gap(6).Children(func() {
		if len(agents) == 0 {
			ui.Text(c, "No subagents yet").FontSize(11).TextColor(theme.TextMuted)
			return
		}
		ui.Scroll(c).Grow(1).FillWidth().Children(func() {
			ui.Column(c).FillWidth().Gap(5).Children(func() {
				for _, agent := range agents {
					p.agent(c, agent, 0, selected)
				}
				if selected == "" {
					return
				}
				ui.Box(c).FillWidth().Height(1).Background(theme.Border)
				ui.Text(c, "Transcript · "+selected).FontSize(10).Bold().TextColor(theme.TextMuted)
				if loading {
					ui.Text(c, "Loading…").FontSize(10.5).TextColor(theme.TextMuted)
				}
				if errText != "" {
					ui.Text(c, errText).FontSize(10.5).TextColor(theme.Danger)
				}
				for _, message := range messages {
					p.message(c, message)
				}
			})
		})
	})
}

func (p *Pane) agent(c *ui.Context, agent activity.Subagent, depth int, selected string) {
	theme := c.Theme()
	name := agent.Name
	if name == "" {
		name = "agent"
	}
	button := ui.ButtonBase(c).FillWidth().Padding(6, 8+float32(depth)*12).Gap(2).
		Radius(7).AlignItems(ui.Start).Label(name)
	button.Children(func() {
		ui.Column(c).FillWidth().Gap(2).Children(func() {
			ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Center).Children(func() {
				ui.Box(c).Size(5, 5).Radius(999).Background(statusColor(theme, agent.Status))
				ui.Text(c, name).FontSize(10.5).Bold().TextColor(theme.Text)
				if agent.Agent != "" {
					ui.Text(c, agent.Agent).FontSize(9.5).TextColor(theme.TextMuted)
				}
				ui.Spacer(c).Grow(1)
				ui.Text(c, agent.Status).FontSize(9).TextColor(statusColor(theme, agent.Status))
			})
			if agent.Task != "" {
				ui.Text(c, agent.Task).FontSize(10).TextColor(theme.TextMuted).MaxLines(2)
			}
			if agent.CurrentTool != "" {
				ui.Text(c, "tool: "+agent.CurrentTool).FontSize(9.5).TextColor(theme.Warning)
			}
		})
	})
	if selected == agent.ID {
		button.Background(theme.SurfaceHover)
	} else {
		button.Background(theme.Surface)
	}
	if button.Clicked() {
		p.selectAgent(agent.ID)
		c.Invalidate()
	}
	for _, child := range agent.Children {
		p.agent(c, child, depth+1, selected)
	}
}

func (p *Pane) selectAgent(id string) {
	p.mu.Lock()
	p.selected = id
	p.loading = true
	p.err = ""
	p.messages = nil
	reader := p.reader
	fn := p.invalidate
	p.mu.Unlock()
	if reader == nil {
		p.mu.Lock()
		p.loading = false
		p.err = "No core transcript reader"
		p.mu.Unlock()
		return
	}
	go func() {
		transcript, err := reader.SubagentMessages(context.Background(), id, 0)
		p.mu.Lock()
		if p.selected != id {
			p.mu.Unlock()
			return
		}
		p.loading = false
		if err != nil {
			p.err = err.Error()
		} else {
			p.messages = transcript.Messages
		}
		p.mu.Unlock()
		if fn != nil {
			fn()
		}
	}()
}

func (p *Pane) message(c *ui.Context, message protocol.Message) {
	theme := c.Theme()
	role := string(message.Role)
	for _, part := range message.Parts {
		text := ""
		if part.Text != nil {
			text = *part.Text
		}
		if strings.TrimSpace(text) == "" {
			continue
		}
		label := role
		if part.Type == protocol.MessagePartTypeThinking {
			label = "thinking"
		} else if part.Type == protocol.MessagePartTypeTool {
			label = "tool"
		}
		ui.Text(c, label).FontSize(9).Bold().TextColor(theme.TextMuted)
		ui.Text(c, text).FontSize(10.5).TextColor(theme.Text).MaxLines(12)
	}
}

func statusColor(theme *ui.Theme, status string) ui.Color {
	switch status {
	case "failed", "aborted":
		return theme.Danger
	case "running", "pending":
		return theme.Warning
	case "completed":
		return theme.Success
	default:
		return theme.TextMuted
	}
}
