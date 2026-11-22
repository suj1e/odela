package subagents

import (
	"context"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/activity"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func (p *Pane) selectAgent(agent activity.Subagent) {
	id := rowID(agent)
	p.mu.Lock()
	p.selected = id
	p.selectedTranscript = agent.TranscriptID
	p.selectedSession = agent.SessionFile
	p.messages = nil
	p.loading = false
	p.err = ""
	reader := p.reader
	p.mu.Unlock()
	if agent.TranscriptID == "" {
		return
	}
	if reader == nil {
		p.mu.Lock()
		p.err = "Transcript reader is unavailable"
		p.mu.Unlock()
		return
	}
	p.loadTranscript(id, agent.TranscriptID, agent.SessionFile)
}

func (p *Pane) loadTranscript(id, transcriptID, sessionFile string) {
	p.mu.Lock()
	p.loading = true
	p.err = ""
	p.messages = nil
	reader := p.reader
	fn := p.invalidate
	p.mu.Unlock()
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		transcript, err := reader.SubagentMessages(ctx, transcriptID, sessionFile, 0)
		p.mu.Lock()
		if p.selected != id {
			p.mu.Unlock()
			return
		}
		p.loading = false
		if err != nil {
			p.err = strings.TrimSpace(err.Error())
		} else {
			p.messages = transcript.Messages
		}
		p.mu.Unlock()
		if fn != nil {
			fn()
		}
	}()
}

func (p *Pane) retry() {
	p.mu.Lock()
	id, transcriptID, sessionFile := p.selected, p.selectedTranscript, p.selectedSession
	p.mu.Unlock()
	if id == "" || transcriptID == "" {
		return
	}
	p.loadTranscript(id, transcriptID, sessionFile)
}

func (p *Pane) detail(c *ui.Context, agent activity.Subagent, messages []protocol.Message, loading bool, errText string) {
	theme := c.Theme()
	ui.Column(c).Grow(1).FillWidth().Gap(6).Children(func() {
		ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Center).Children(func() {
			ui.Box(c).Size(7, 7).Radius(999).Background(statusColor(theme, agent.Status))
			ui.Text(c, agent.Name).FontSize(11).Bold().TextColor(theme.Text).SingleLine()
			if agent.Agent != "" {
				ui.Text(c, agent.Agent).FontSize(9.5).TextColor(theme.TextMuted).SingleLine()
			}
			ui.Spacer(c).Grow(1)
			ui.Text(c, agent.Status).FontSize(9).TextColor(statusColor(theme, agent.Status))
		})
		if agent.Task != "" {
			ui.Text(c, agent.Task).FontSize(9.5).TextColor(theme.TextMuted).MaxLines(2)
		}
		ui.Box(c).FillWidth().Height(1).Background(theme.Border)
		ui.Scroll(c).Grow(1).FillWidth().Children(func() {
			ui.Column(c).FillWidth().Gap(6).Children(func() {
				if agent.TranscriptID == "" {
					p.output(c, agent, "Final output", "Captured from the parent task call; no live child transcript is available.")
					return
				}
				if loading {
					ui.Column(c).FillWidth().Padding(8).Radius(7).Background(theme.Surface).Children(func() {
						ui.Text(c, "Loading transcript…").FontSize(10).TextColor(theme.TextMuted)
					})
					return
				}
				if errText != "" {
					p.errorState(c, errText)
					if agent.Output != "" {
						p.output(c, agent, "Captured output", "The live transcript failed, but the task result is still available.")
					}
					return
				}
				if len(messages) == 0 {
					ui.Text(c, "No messages captured for this agent.").FontSize(10).TextColor(theme.TextMuted)
					return
				}
				for _, message := range messages {
					p.message(c, message)
				}
			})
		})
	})
}

func (p *Pane) output(c *ui.Context, agent activity.Subagent, title, hint string) {
	theme := c.Theme()
	ui.Column(c).FillWidth().Padding(8).Gap(3).Radius(7).Background(theme.Surface).Children(func() {
		ui.Text(c, title).FontSize(9).Bold().TextColor(theme.TextMuted)
		if agent.Output == "" {
			ui.Text(c, "No output was captured.").FontSize(10).TextColor(theme.TextMuted)
			return
		}
		ui.Text(c, agent.Output).FontSize(10.5).TextColor(theme.Text)
		if hint != "" {
			ui.Text(c, hint).FontSize(9).TextColor(theme.TextMuted)
		}
	})
}

func (p *Pane) errorState(c *ui.Context, message string) {
	theme := c.Theme()
	ui.Column(c).FillWidth().Padding(8).Gap(4).Radius(7).Background(theme.Surface).
		Border(1, theme.Danger).Children(func() {
		ui.Text(c, "Transcript unavailable").FontSize(10).Bold().TextColor(theme.Danger)
		ui.Text(c, message).FontSize(9.5).TextColor(theme.TextMuted).MaxLines(4)
		ui.Text(c, "The agent may have been restored with an older core session.").FontSize(9).TextColor(theme.TextMuted)
		retry := ui.ButtonBase(c).Padding(4, 8).Radius(5).Background(theme.SurfaceHover).Label("Retry transcript")
		retry.Children(func() {
			ui.Text(c, "Retry").FontSize(9.5).TextColor(theme.Text)
		})
		if retry.Clicked() {
			p.retry()
			c.Invalidate()
		}
	})
}

func (p *Pane) message(c *ui.Context, message protocol.Message) {
	theme := c.Theme()
	for _, part := range message.Parts {
		text := ""
		if part.Text != nil {
			text = *part.Text
		}
		if strings.TrimSpace(text) == "" {
			continue
		}
		label := string(message.Role)
		if part.Type == protocol.MessagePartTypeThinking {
			label = "thinking"
		} else if part.Type == protocol.MessagePartTypeTool {
			label = "tool"
		}
		ui.Column(c).FillWidth().Padding(8).Gap(3).Radius(7).Background(theme.Surface).Children(func() {
			ui.Text(c, label).FontSize(9).Bold().TextColor(theme.TextMuted)
			ui.Text(c, text).FontSize(10.5).TextColor(theme.Text)
		})
	}
}
