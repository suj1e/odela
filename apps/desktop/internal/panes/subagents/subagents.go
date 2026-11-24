package subagents

import (
	"context"
	"fmt"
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
	SubagentMessages(context.Context, string, string, int) (client.SubagentTranscript, error)
}

// Pane lists subagent rows and shows the selected child transcript.
type Pane struct {
	source Source
	reader TranscriptReader
	id     string

	mu                 sync.Mutex
	selected           string
	selectedTranscript string
	selectedSession    string
	messages           []protocol.Message
	loading            bool
	err                string
	invalidate         func()
}

// New returns a subagents pane reading source.
func New(source Source, reader TranscriptReader) *Pane {
	return &Pane{source: source, reader: reader, id: "subagents"}
}

func (p *Pane) ID() string              { return p.id }
func (p *Pane) Kind() protocol.PaneKind { return protocol.PaneKindSubagents }
func (p *Pane) Title() string           { return "Subagents" }

// TabTitle carries the visible child count without changing the pane title.
func (p *Pane) TabTitle() string {
	if p.source == nil {
		return "Subagents"
	}
	if count := len(p.source.Subagents()); count > 0 {
		return fmt.Sprintf("Subagents %d", count)
	}
	return "Subagents"
}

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
	if len(agents) == 0 {
		ui.Column(c).Fill().Justify(ui.Center).AlignItems(ui.Center).Gap(4).Children(func() {
			ui.Text(c, "No subagents yet").FontSize(11).Bold().TextColor(theme.TextMuted)
			ui.Text(c, "Task calls will appear here while they run.").FontSize(10).TextColor(theme.TextMuted)
		})
		return
	}
	selectedAgent, hasSelected := findAgent(agents, selected)
	width, _ := c.Size()
	if width >= 560 {
		ui.Row(c).Fill().Padding(9).Gap(9).Children(func() {
			ui.Column(c).Width(210).FillHeight().Gap(6).Children(func() {
				p.summary(c, agents)
				p.list(c, agents, selected, true)
			})
			ui.Box(c).Width(1).FillHeight().Background(theme.Border)
			ui.Column(c).Grow(1).FillHeight().Children(func() {
				if hasSelected {
					p.detail(c, selectedAgent, messages, loading, errText)
				} else {
					p.emptyDetail(c)
				}
			})
		})
		return
	}
	ui.Column(c).Fill().Padding(9).Gap(7).Children(func() {
		p.summary(c, agents)
		p.list(c, agents, selected, false)
		ui.Box(c).FillWidth().Height(1).Background(theme.Border)
		if hasSelected {
			p.detail(c, selectedAgent, messages, loading, errText)
		} else {
			p.emptyDetail(c)
		}
	})
}

func (p *Pane) list(c *ui.Context, agents []activity.Subagent, selected string, grow bool) {
	scroll := ui.Scroll(c).FillWidth()
	if grow {
		scroll.Grow(1)
	} else {
		scroll.MaxHeight(120)
	}
	scroll.Children(func() {
		ui.Column(c).FillWidth().Gap(3).Children(func() {
			for _, agent := range agents {
				p.agent(c, agent, 0, selected)
			}
		})
	})
}

func (p *Pane) emptyDetail(c *ui.Context) {
	theme := c.Theme()
	ui.Column(c).Grow(1).FillWidth().Justify(ui.Center).AlignItems(ui.Center).Gap(3).Children(func() {
		ui.Text(c, "Select an agent").FontSize(10.5).Bold().TextColor(theme.TextMuted)
		ui.Text(c, "Inspect its transcript or captured output.").FontSize(9.5).TextColor(theme.TextMuted)
	})
}

func (p *Pane) summary(c *ui.Context, agents []activity.Subagent) {
	theme := c.Theme()
	running := countStatus(agents, "running") + countStatus(agents, "pending")
	done := countStatus(agents, "completed")
	ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Center).Children(func() {
		ui.Text(c, "Agents").FontSize(9).Bold().TextColor(theme.TextMuted)
		ui.Text(c, fmt.Sprintf("%d", len(agents))).FontSize(9).TextColor(theme.TextMuted)
		ui.Spacer(c).Grow(1)
		if running > 0 {
			ui.Text(c, fmt.Sprintf("%d active", running)).FontSize(9).TextColor(theme.Warning)
		}
		if done > 0 {
			ui.Text(c, fmt.Sprintf("%d done", done)).FontSize(9).TextColor(theme.Success)
		}
	})
}

func (p *Pane) agent(c *ui.Context, agent activity.Subagent, depth int, selected string) {
	theme := c.Theme()
	name := agent.Name
	if name == "" {
		name = "agent"
	}
	id := rowID(agent)
	button := ui.ButtonBase(c).FillWidth().Padding(6, 8+float32(depth)*11).
		Radius(8).Background(theme.Surface).AlignItems(ui.Start).Label(name)
	if selected == id {
		button.Background(theme.SurfaceHover)
	}
	button.Children(func() {
		ui.Row(c).FillWidth().Gap(7).AlignItems(ui.Start).Children(func() {
			ui.Box(c).Size(6, 6).Radius(999).Background(statusColor(theme, agent.Status))
			ui.Column(c).Grow(1).Gap(2).Children(func() {
				ui.Row(c).FillWidth().Gap(5).AlignItems(ui.Center).Children(func() {
					ui.Text(c, name).FontSize(10.5).Bold().TextColor(theme.Text).SingleLine()
					if agent.Agent != "" {
						ui.Text(c, agent.Agent).FontSize(9.5).TextColor(theme.TextMuted).SingleLine()
					}
					ui.Spacer(c).Grow(1)
					ui.Text(c, agent.Status).FontSize(9).TextColor(statusColor(theme, agent.Status))
				})
				if agent.Task != "" {
					ui.Text(c, agent.Task).FontSize(9.5).TextColor(theme.TextMuted).MaxLines(1)
				}
				if agent.CurrentTool != "" {
					ui.Text(c, "tool · "+agent.CurrentTool).FontSize(9).TextColor(theme.Warning).MaxLines(1)
				}
			})
		})
	})
	if button.Clicked() {
		p.selectAgent(agent)
		c.Invalidate()
	}
	for _, child := range agent.Children {
		p.agent(c, child, depth+1, selected)
	}
}

func rowID(agent activity.Subagent) string {
	if agent.ID != "" {
		return agent.ID
	}
	return agent.Name
}

func findAgent(agents []activity.Subagent, id string) (activity.Subagent, bool) {
	for _, agent := range agents {
		if rowID(agent) == id {
			return agent, true
		}
		if child, ok := findAgent(agent.Children, id); ok {
			return child, true
		}
	}
	return activity.Subagent{}, false
}

func countStatus(agents []activity.Subagent, status string) int {
	count := 0
	for _, agent := range agents {
		if agent.Status == status {
			count++
		}
		count += countStatus(agent.Children, status)
	}
	return count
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
