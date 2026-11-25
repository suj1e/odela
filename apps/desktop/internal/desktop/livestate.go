package desktop

import (
	"github.com/suj1e/odela/apps/desktop/internal/panes/chat"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// chatStatus is called by the chat consumer and by the send path. It only
// publishes the state; View applies it on the UI thread.
func (a *App) chatStatus(status chat.Status) {
	a.liveState.Store(int32(status))
	a.invalidate()
}

// chatSessionUpdate only publishes the update; View applies it on the UI
// thread, like chatStatus and generated titles.
func (a *App) chatSessionUpdate(update chat.SessionUpdate) {
	a.liveSession.Store(&update)
	a.invalidate()
}

func (a *App) applyLiveSession() {
	update := a.liveSession.Swap(nil)
	if update == nil || a.shell == nil {
		return
	}
	if update.Model != "" {
		a.shell.Session.Model = update.Model
	}
	if update.Thinking != "" {
		a.shell.Session.Thinking = update.Thinking
	}
	i := a.spaceIndex(a.activeSpace)
	if i >= 0 {
		space := &a.spaces[i]
		if update.Title != "" && validTitle(update.Title) &&
			(space.Name == "" || space.Name == sessionLabel(space.Path)) {
			space.Name = update.Title
			a.shell.SetSpaces(a.spaces, a.activeSpace)
			a.saveSpaces()
		}
	}
}

func (a *App) applyLiveState() {
	value := a.liveState.Load()
	if value < 0 {
		return
	}
	var state shell.SessionState
	switch chat.Status(value) {
	case chat.StatusWorking:
		state = shell.SessionWorking
	case chat.StatusBlocked:
		state = shell.SessionBlocked
	case chat.StatusError:
		state = shell.SessionError
	case chat.StatusDone:
		state = shell.SessionDone
	default:
		state = shell.SessionIdle
	}
	changed := a.shell.Session.State != state
	a.shell.Session.State = state
	if i := a.spaceIndex(a.activeSpace); i >= 0 {
		if a.spaces[i].State != state {
			a.spaces[i].State = state
			changed = true
		}
		if changed {
			a.shell.SetSpaces(a.spaces, a.activeSpace)
			a.saveSpaces()
		}
	}
}
