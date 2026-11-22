package desktop

import (
	"github.com/suj1e/odela/apps/desktop/internal/activity"
	"github.com/suj1e/odela/apps/desktop/internal/panes/jobs"
	"github.com/suj1e/odela/apps/desktop/internal/panes/subagents"
)

type activitySource interface {
	Subagents() []activity.Subagent
	Jobs() []activity.Job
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
	a.jobs = jobs.New(source)
}

func (a *App) wireActivityHandler() {
	setter, ok := a.chat.(interface{ SetActivityHandler(func()) })
	if !ok {
		return
	}
	setter.SetActivityHandler(a.refreshActivity)
	a.refreshActivity()
}

// refreshActivity shows the activity panes only while they have rows.
func (a *App) refreshActivity() {
	if a.shell == nil {
		return
	}
	source, ok := a.chat.(activitySource)
	if !ok {
		return
	}
	if a.subagents != nil {
		a.shell.SetVisible(a.subagents.ID(), len(source.Subagents()) > 0)
	}
	if a.jobs != nil {
		a.shell.SetVisible(a.jobs.ID(), len(source.Jobs()) > 0)
	}
}
