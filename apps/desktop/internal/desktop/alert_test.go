package desktop

import (
	"testing"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/panes/chat"
	"github.com/suj1e/odela/apps/desktop/internal/settings"
)

func TestAlertPreferencesAndMessages(t *testing.T) {
	prefs := settings.Default()
	if !alertEnabled(prefs, chat.AlertTurnComplete) ||
		!alertEnabled(prefs, chat.AlertApprovalNeeded) ||
		!alertEnabled(prefs, chat.AlertBackgroundFailure) {
		t.Fatal("default alerts should be enabled")
	}
	prefs.Alerts.ApprovalNeeded = false
	if alertEnabled(prefs, chat.AlertApprovalNeeded) {
		t.Fatal("approval alert stayed enabled")
	}
	if alertEnabled(prefs, chat.AlertKind(99)) {
		t.Fatal("unknown alert enabled")
	}

	i18n.SetLanguage(i18n.ZH)
	defer i18n.SetLanguage(i18n.ZH)
	opts := alertOptions(chat.Alert{Kind: chat.AlertApprovalNeeded, Detail: "允许写入？"})
	if opts.Title != "需要审批" || opts.Body != "允许写入？" {
		t.Fatalf("zh alert = %+v", opts)
	}
	i18n.SetLanguage(i18n.EN)
	opts = alertOptions(chat.Alert{Kind: chat.AlertTurnComplete})
	if opts.Title != "Turn complete" || opts.Body != "The turn finished." {
		t.Fatalf("en alert = %+v", opts)
	}
}
