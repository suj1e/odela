package desktop

import (
	"github.com/suj1e/odela/apps/desktop/internal/activity"
	"github.com/suj1e/odela/apps/desktop/internal/panes/jobs"
	"github.com/suj1e/odela/apps/desktop/internal/panes/subagents"
	"github.com/suj1e/odela/apps/desktop/internal/panes/workbench"
)

type activitySource interface {
	Subagents() []activity.Subagent
	Jobs() []activity.Job
	ToolRecords() []activity.ToolRecord
}

func (a *App) setupActivityPanes() {
	source, ok := a.chat.(activitySource)
	if !ok {
		return
	}
	a.subagents = subagents.New(source)
	a.jobs = jobs.New(source)
	a.workbench = workbench.New(source)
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
	if a.workbench != nil {
		a.shell.SetVisible(a.workbench.ID(), len(source.ToolRecords()) > 0)
	}
}
