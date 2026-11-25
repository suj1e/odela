package chat

import (
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func TestWorkingViewFollowsTurnLifecycle(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	now := time.Now()
	if got := pane.workingViewAt(now); got.kind != workingNone {
		t.Fatalf("idle kind = %d, want none", got.kind)
	}

	pane.turnActive = true
	pane.workingAt = now.Add(-137 * time.Second)
	pane.streamThinking = 0
	got := pane.workingViewAt(now)
	if got.kind != workingThinking {
		t.Fatalf("thinking kind = %d", got.kind)
	}
	if got.verb != "Working" {
		t.Fatalf("thinking verb = %q, want Working", got.verb)
	}
	if !got.started.Equal(pane.workingAt) {
		t.Fatalf("started = %v, want %v", got.started, pane.workingAt)
	}

	pane.streamThinking = -1
	pane.streamText = 0
	got = pane.workingViewAt(now)
	if got.kind != workingReplying {
		t.Fatalf("replying kind = %d", got.kind)
	}
	if got.verb != "Working" {
		t.Fatalf("replying verb = %q, want Working", got.verb)
	}
}

func TestWorkingViewPrefersWaitingAndStopping(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	now := time.Now()
	pane.turnActive = true
	pane.workingAt = now
	pane.entries = []entry{
		{kind: entryTool, toolName: "bash", toolStatus: string(protocol.ToolStatusRunning)},
	}
	pane.pending = []protocol.UiRequest{{Title: "Run just check"}}
	got := pane.workingViewAt(now)
	if got.kind != workingWaiting {
		t.Fatalf("waiting kind = %d", got.kind)
	}
	if got.verb == "" {
		t.Fatal("waiting verb is empty")
	}

	pane.pending = nil
	pane.abortSent = true
	if got := pane.workingViewAt(now); got.kind != workingStopping || got.verb == "" {
		t.Fatalf("stopping view = %+v", got)
	}
}

func TestWorkingViewNamesNewestToolAndCountsParallel(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	now := time.Now()
	pane.turnActive = true
	pane.workingAt = now
	pane.entries = []entry{
		{kind: entryTool, toolName: "read", toolStatus: string(protocol.ToolStatusRunning),
			toolInput: map[string]interface{}{"path": `D:\dev\odela\apps\desktop\main.go`}},
		{kind: entryTool, toolName: "grep", toolStatus: string(protocol.ToolStatusRunning),
			toolInput: map[string]interface{}{"pattern": "workingRow"}},
		{kind: entryTool, toolName: "edit", toolStatus: string(protocol.ToolStatusCompleted)},
	}
	got := pane.workingViewAt(now)
	if got.kind != workingTool {
		t.Fatalf("tool kind = %d", got.kind)
	}
	if got.verb == "" {
		t.Fatal("tool verb is empty")
	}
	if got.extra != 1 {
		t.Fatalf("extra = %d, want 1", got.extra)
	}
	if got.toolIndex != 1 {
		t.Fatalf("toolIndex = %d, want 1", got.toolIndex)
	}
}

func TestWorkingViewDoesNotShowUserTopic(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.turnActive = true
	pane.entries = []entry{
		{kind: entryUser, text: "release check 主流程走一遍\n顺便看日志"},
		{kind: entryTool, toolName: "read", toolStatus: string(protocol.ToolStatusRunning)},
	}
	got := pane.workingViewAt(time.Now())
	if got.verb != toolWorkingVerb("read") {
		t.Fatalf("verb = %q, want %q", got.verb, toolWorkingVerb("read"))
	}
}

func TestWorkingViewPrefersToolIntent(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.turnActive = true
	pane.entries = []entry{
		{kind: entryUser, text: "release check 主流程走一遍"},
		{kind: entryTool, toolName: "read", toolStatus: string(protocol.ToolStatusRunning),
			toolIntent: "Reading release check main flow"},
	}
	got := pane.workingViewAt(time.Now())
	if got.kind != workingTool {
		t.Fatalf("kind = %d", got.kind)
	}
	if got.verb != "Reading release check main flow" {
		t.Fatalf("verb = %q, want tool intent", got.verb)
	}
}

func TestWorkingElapsedFormat(t *testing.T) {
	cases := []struct {
		d    time.Duration
		want string
	}{
		{400 * time.Millisecond, "0s"},
		{17 * time.Second, "17s"},
		{2*time.Minute + 17*time.Second, "2m 17s"},
		{59*time.Minute + 59*time.Second, "59m 59s"},
		{time.Hour + 2*time.Minute, "1h 02m"},
	}
	for _, tc := range cases {
		if got := workingElapsed(tc.d); got != tc.want {
			t.Fatalf("workingElapsed(%v) = %q, want %q", tc.d, got, tc.want)
		}
	}
}

func TestWorkingRowRendersTimerAndActivity(t *testing.T) {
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
	}, 900, 40, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	if !tt.HasText("2m 17s") {
		t.Fatalf("timer missing: %v", tt.Texts())
	}
	if !tt.HasText(i18n.L("读取")) {
		t.Fatalf("tool verb missing: %v", tt.Texts())
	}
	if tt.HasText("release check 主流程走一遍") {
		t.Fatalf("user topic leaked into running line: %v", tt.Texts())
	}
}

func TestWorkingRowThinkingIsWorking(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.turnActive = true
	pane.entries = []entry{{kind: entryUser, text: "hi"}}
	pane.streamThinking = 0
	tt := ui.NewTesterWith(func(c *ui.Context) {
		pane.workingRow(c)
	}, 900, 40, ui.TesterOptions{Preferences: ui.Preferences{ReduceMotion: true}})
	if !tt.HasText("Working") {
		t.Fatalf("running line missing Working: %v", tt.Texts())
	}
	if tt.HasText("hi") {
		t.Fatalf("user topic leaked into thinking line: %v", tt.Texts())
	}
}
