package chat

import (
	"testing"

	"github.com/egoist/mygo/ui"
)

// paneHeaderView wraps a pane with the shell's chat header so tests exercise
// the session-tools entry where the app actually renders it.
func paneHeaderView(p *Pane) func(*ui.Context) {
	return func(c *ui.Context) {
		ui.Column(c).Fill().Children(func() {
			ui.Row(c).FillWidth().Height(44).Padding(0, 14).AlignItems(ui.Center).Children(func() {
				ui.Spacer(c).Grow(1)
				p.HeaderActions(c)
			})
			p.View(c)
		})
	}
}

// openMore reveals the session tools in the chat header, not the composer.
func openMore(t *testing.T, tt *ui.Tester) {
	t.Helper()
	if err := tt.Click("会话工具"); err != nil {
		t.Fatalf("open session tools: %v", err)
	}
	tt.Frame()
}
