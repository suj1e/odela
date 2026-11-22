package subagents

import (
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/activity"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Source supplies the latest task-agent snapshot.
type Source interface {
	Subagents() []activity.Subagent
}

// Pane lists subagent rows in the dock.
type Pane struct {
	source Source
	id     string
}

// New returns a subagents pane reading source.
func New(source Source) *Pane {
	return &Pane{source: source, id: "subagents"}
}

func (p *Pane) ID() string              { return p.id }
func (p *Pane) Kind() protocol.PaneKind { return protocol.PaneKindSubagents }
func (p *Pane) Title() string           { return "Subagents" }
func (p *Pane) View(c *ui.Context)      { p.Content(c) }
func (p *Pane) Content(c *ui.Context) {
	agents := p.source.Subagents()
	if len(agents) == 0 {
		ui.Text(c, "No subagents yet").FontSize(11).TextColor(c.Theme().TextMuted)
		return
	}
	ui.Scroll(c).Fill().Children(func() {
		ui.Column(c).FillWidth().Padding(10).Gap(8).Children(func() {
			for _, agent := range agents {
				p.agent(c, agent, 0)
			}
		})
	})
}

func (p *Pane) agent(c *ui.Context, agent activity.Subagent, depth int) {
	theme := c.Theme()
	name := agent.Name
	if name == "" {
		name = "agent"
	}
	ui.Column(c).FillWidth().Padding(7, 8+float32(depth)*12).Gap(3).Radius(7).
		Background(theme.Surface).Children(func() {
		ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Center).Children(func() {
			ui.Box(c).Size(5, 5).Radius(999).Background(statusColor(theme, agent.Status))
			ui.Text(c, name).FontSize(11).Bold().TextColor(theme.Text)
			if agent.Agent != "" {
				ui.Text(c, agent.Agent).FontSize(10).TextColor(theme.TextMuted)
			}
			ui.Spacer(c).Grow(1)
			ui.Text(c, agent.Status).FontSize(9.5).TextColor(statusColor(theme, agent.Status))
		})
		if agent.Task != "" {
			ui.Text(c, agent.Task).FontSize(10.5).TextColor(theme.TextMuted).MaxLines(2)
		}
		if agent.CurrentTool != "" {
			ui.Text(c, "tool: "+agent.CurrentTool).FontSize(9.5).TextColor(theme.Warning)
		}
		if agent.Context != "" {
			ui.Text(c, "context: "+agent.Context).FontSize(9.5).TextColor(theme.TextMuted)
		}
		if agent.Output != "" {
			ui.Text(c, agent.Output).Font("monospace").FontSize(10).
				TextColor(theme.TextMuted).MaxLines(5)
		}
	})
	for _, child := range agent.Children {
		p.agent(c, child, depth+1)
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
