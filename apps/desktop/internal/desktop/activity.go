package desktop

import (
	"github.com/suj1e/odela/apps/desktop/internal/activity"
	"github.com/suj1e/odela/apps/desktop/internal/panes/subagents"
)

type activitySource interface {
	Subagents() []activity.Subagent
}

func (a *App) setupActivityPanes() {
	source, ok := a.chat.(activitySource)
	if !ok {
		return
	}
	var reader subagents.TranscriptReader
	if value, ok := a.core.(subagents.TranscriptReader); ok {
		reader = value
	}
	a.subagents = subagents.New(source, reader)
}

func (a *App) wireActivityHandler() {
	setter, ok := a.chat.(interface{ SetActivityHandler(func()) })
	if !ok {
		return
	}
	setter.SetActivityHandler(a.refreshActivity)
	a.refreshActivity()
}

// refreshActivity hides an open subagents tab once it has no rows. It never
// opens the panel on its own: activity earns a tab only when the user opens
// it, so background work cannot take over the right panel.
func (a *App) refreshActivity() {
	if a.shell == nil {
		return
	}
	source, ok := a.chat.(activitySource)
	if !ok {
		return
	}
	if a.subagents != nil && a.shell.Registry.IsVisible(a.subagents.ID()) && len(source.Subagents()) == 0 {
		a.shell.ClosePanelTab(a.subagents.ID())
	}
}
