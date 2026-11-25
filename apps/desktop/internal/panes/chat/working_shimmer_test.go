package chat

import (
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func TestWorkingShimmerSkipsStilledStates(t *testing.T) {
	working := []workingKind{workingThinking, workingReplying, workingTool}
	for _, kind := range working {
		if _, on := workingShimmerFor(kind, 2*time.Second, false); !on {
			t.Fatalf("kind %d lost its shimmer", kind)
		}
		if _, on := workingShimmerFor(kind, 2*time.Second, true); on {
			t.Fatalf("kind %d shimmers under reduced motion", kind)
		}
		if _, on := workingShimmerFor(kind, -time.Second, false); on {
			t.Fatalf("kind %d shimmers before the turn started", kind)
		}
	}
	for _, kind := range []workingKind{workingWaiting, workingStopping, workingNone} {
		if _, on := workingShimmerFor(kind, 2*time.Second, false); on {
			t.Fatalf("kind %d shimmers while still", kind)
		}
	}
}

// The effect paints the glyphs themselves, so the row must still render its
// timer and verb when motion is on.
func TestWorkingRowShimmersWhileMotionIsOn(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.turnActive = true
	pane.entries = []entry{
		{kind: entryUser, text: "release check 主流程走一遍"},
		{
			kind: entryTool, toolName: "read",
			toolStatus: string(protocol.ToolStatusRunning),
			toolInput:  map[string]interface{}{"path": "apps/desktop/internal/panes/chat/composer.go"},
		},
	}
	started := false
	tt := ui.NewTesterWith(func(c *ui.Context) {
		if !started {
			pane.workingAt = c.Now().Add(-137 * time.Second)
			started = true
		}
		pane.workingRow(c)
	}, 900, 40, ui.TesterOptions{})
	if !tt.HasText("2m 17s") {
		t.Fatalf("timer missing: %v", tt.Texts())
	}
	if !tt.HasText("读取") {
		t.Fatalf("verb missing: %v", tt.Texts())
	}
}
