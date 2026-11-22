package workbench

import (
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/activity"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Source supplies completed tool records.
type Source interface {
	ToolRecords() []activity.ToolRecord
}

// Pane is the tabbed memory/skill/checkpoint/security/web/code view.
type Pane struct {
	source Source
	id     string
	tab    string
}

var tabs = []string{"Memory", "Skills", "Checkpoints", "Security", "Web", "GitHub", "Code"}

// New returns a workbench pane reading source.
func New(source Source) *Pane {
	return &Pane{source: source, id: "workbench", tab: tabs[0]}
}

func (p *Pane) ID() string              { return p.id }
func (p *Pane) Kind() protocol.PaneKind { return protocol.PaneKindWorkbench }
func (p *Pane) Title() string           { return "Workbench" }
func (p *Pane) View(c *ui.Context)      { p.Content(c) }

func (p *Pane) Content(c *ui.Context) {
	theme := c.Theme()
	ui.Column(c).Fill().Padding(8).Gap(8).Children(func() {
		ui.Row(c).FillWidth().Gap(4).Children(func() {
			for _, tab := range tabs {
				selected := tab == p.tab
				button := ui.ButtonBase(c).Height(22).Padding(0, 7).Radius(5).
					AlignItems(ui.Center).Label(tab)
				button.Children(func() {
					color := theme.TextMuted
					if selected {
						color = theme.Text
					}
					ui.Text(c, tab).FontSize(10.5).Bold().TextColor(color)
				})
				if selected {
					button.Background(theme.Surface)
				}
				if button.Clicked() {
					p.tab = tab
					c.Invalidate()
				}
			}
		})
		records := p.records()
		if len(records) == 0 {
			ui.Text(c, "Nothing in "+p.tab).FontSize(11).TextColor(theme.TextMuted)
			return
		}
		ui.Scroll(c).Grow(1).FillWidth().Children(func() {
			ui.Column(c).FillWidth().Gap(6).Children(func() {
				for _, record := range records {
					ui.Column(c).FillWidth().Padding(7, 8).Gap(3).Radius(7).
						Background(theme.Surface).Children(func() {
						ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Center).Children(func() {
							ui.Text(c, record.Name).FontSize(10.5).Bold().TextColor(theme.Text)
							if record.Title != "" {
								ui.Text(c, record.Title).FontSize(10).TextColor(theme.TextMuted).SingleLine()
							}
							ui.Spacer(c).Grow(1)
							ui.Text(c, record.Status).FontSize(9.5).TextColor(recordColor(theme, record.Status))
						})
						if record.Body != "" {
							ui.Text(c, record.Body).Font("monospace").FontSize(10).
								TextColor(theme.TextMuted).MaxLines(8)
						}
					})
				}
			})
		})
	})
}

func (p *Pane) records() []activity.ToolRecord {
	var out []activity.ToolRecord
	for _, record := range p.source.ToolRecords() {
		if strings.EqualFold(record.Category, p.tab) {
			out = append(out, record)
		}
	}
	return out
}

func recordColor(theme *ui.Theme, status string) ui.Color {
	switch status {
	case "failed", "cancelled":
		return theme.Danger
	case "running":
		return theme.Warning
	default:
		return theme.Success
	}
}
