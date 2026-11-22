package jobs

import (
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/activity"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Source supplies the latest background-job snapshot.
type Source interface {
	Jobs() []activity.Job
}

// Pane lists background tools in the dock.
type Pane struct {
	source Source
	id     string
}

// New returns a jobs pane reading source.
func New(source Source) *Pane {
	return &Pane{source: source, id: "jobs"}
}

func (p *Pane) ID() string              { return p.id }
func (p *Pane) Kind() protocol.PaneKind { return protocol.PaneKindJobs }
func (p *Pane) Title() string           { return "Jobs" }
func (p *Pane) View(c *ui.Context)      { p.Content(c) }
func (p *Pane) Content(c *ui.Context) {
	jobs := p.source.Jobs()
	if len(jobs) == 0 {
		ui.Text(c, "No background jobs").FontSize(11).TextColor(c.Theme().TextMuted)
		return
	}
	theme := c.Theme()
	ui.Scroll(c).Fill().Children(func() {
		ui.Column(c).FillWidth().Padding(10).Gap(7).Children(func() {
			for _, job := range jobs {
				ui.Column(c).FillWidth().Padding(7, 8).Gap(3).Radius(7).
					Background(theme.Surface).Children(func() {
					ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Center).Children(func() {
						ui.Box(c).Size(5, 5).Radius(999).Background(jobColor(theme, job.Status))
						ui.Text(c, job.Name).FontSize(11).Bold().TextColor(theme.Text)
						ui.Spacer(c).Grow(1)
						ui.Text(c, job.Status).FontSize(9.5).TextColor(jobColor(theme, job.Status))
					})
					if job.Command != "" {
						ui.Text(c, job.Command).Font("monospace").FontSize(10).
							TextColor(theme.TextMuted).MaxLines(2)
					}
					if job.Output != "" {
						ui.Text(c, job.Output).Font("monospace").FontSize(10).
							TextColor(theme.TextMuted).MaxLines(4)
					}
				})
			}
		})
	})
}

func jobColor(theme *ui.Theme, status string) ui.Color {
	switch status {
	case "running":
		return theme.Warning
	case "completed":
		return theme.Success
	case "failed", "cancelled":
		return theme.Danger
	default:
		return theme.TextMuted
	}
}
