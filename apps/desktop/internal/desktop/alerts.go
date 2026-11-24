package desktop

import (
	"github.com/egoist/mygo"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/panes/chat"
	"github.com/suj1e/odela/apps/desktop/internal/settings"
)

// chatAlert turns chat intent into a desktop notification. It is called from
// the chat consumer goroutine, so it only reads immutable app state and the
// settings snapshot.
func (a *App) chatAlert(alert chat.Alert) {
	if a.win == nil {
		// Tests and headless startup have no window main loop; asking MyGo for
		// notification support would block waiting for that loop.
		return
	}
	prefs := a.prefs.Settings()
	if !alertEnabled(prefs, alert.Kind) || a.winFocused.Load() || !mygo.NotificationsSupported() {
		return
	}
	mygo.NewNotification(alertOptions(alert)).Show()
}

func alertEnabled(prefs settings.Settings, kind chat.AlertKind) bool {
	switch kind {
	case chat.AlertTurnComplete:
		return prefs.Alerts.TurnComplete
	case chat.AlertApprovalNeeded:
		return prefs.Alerts.ApprovalNeeded
	case chat.AlertBackgroundFailure:
		return prefs.Alerts.BackgroundFailure
	}
	return false
}

func alertOptions(alert chat.Alert) mygo.NotificationOptions {
	var title, body, id string
	switch alert.Kind {
	case chat.AlertApprovalNeeded:
		title = i18n.T("需要审批", "Approval needed")
		body = alert.Detail
		id = "odela-approval"
	case chat.AlertBackgroundFailure:
		title = i18n.T("后台失败", "Background failure")
		body = alert.Detail
		id = "odela-background-failure"
	default:
		title = i18n.T("回合完成", "Turn complete")
		body = i18n.T("回合已完成。", "The turn finished.")
		id = "odela-turn-complete"
	}
	if body == "" {
		body = i18n.T("会话需要你的注意。", "The session needs your attention.")
	}
	return mygo.NotificationOptions{ID: id, Group: "odela", Title: title, Body: body}
}
