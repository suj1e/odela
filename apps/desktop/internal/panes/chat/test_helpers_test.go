package chat

import (
	"testing"

	"github.com/egoist/mygo/ui"
)

// openMore reveals the session tools that live behind the composer footer's
// progressive-disclosure menu.
func openMore(t *testing.T, tt *ui.Tester) {
	t.Helper()
	if err := tt.Click("更多"); err != nil {
		t.Fatalf("open composer more menu: %v", err)
	}
	tt.Frame()
}
