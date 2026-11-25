package chat

import (
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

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
	if !got.started.Equal(pane.workingAt) {
		t.Fatalf("started = %v, want %v", got.started, pane.workingAt)
	}

	pane.streamThinking = -1
	pane.streamText = 0
	if got := pane.workingViewAt(now); got.kind != workingReplying {
		t.Fatalf("replying kind = %d", got.kind)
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
	if got.subject != "Run just check" {
		t.Fatalf("waiting subject = %q", got.subject)
	}

	pane.pending = nil
	pane.abortSent = true
	if got := pane.workingViewAt(now); got.kind != workingStopping {
		t.Fatalf("stopping kind = %d", got.kind)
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
	if got.subject != "workingRow" {
		t.Fatalf("subject = %q", got.subject)
	}
	if got.extra != 1 {
		t.Fatalf("extra = %d, want 1", got.extra)
	}
	if got.toolIndex != 1 {
		t.Fatalf("toolIndex = %d, want 1", got.toolIndex)
	}
}

func TestWorkingViewUsesUserTopicOverToolPath(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.turnActive = true
	pane.entries = []entry{
		{kind: entryUser, text: "release check 主流程走一遍\n顺便看日志"},
		{kind: entryTool, toolName: "read", toolStatus: string(protocol.ToolStatusRunning),
			toolInput: map[string]interface{}{"path": "apps/desktop/internal/panes/chat/composer.go"}},
	}
	got := pane.workingViewAt(time.Now())
	if got.subject != "release check 主流程走一遍" {
		t.Fatalf("subject = %q", got.subject)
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
	if got.subject != "Reading release check main flow" || got.verb != "" {
		t.Fatalf("line = %q / %q", got.verb, got.subject)
	}
}

func TestWorkingSubjectShortensPaths(t *testing.T) {
	got := workingSubject(entry{toolInput: map[string]interface{}{
		"path": `D:\dev\odela\apps\desktop\internal\panes\chat\composer.go`,
	}})
	if got != "…/panes/chat/composer.go" {
		t.Fatalf("subject = %q", got)
	}
	if got := workingSubject(entry{toolInput: map[string]interface{}{
		"command": "just check",
	}}); got != "just check" {
		t.Fatalf("command subject = %q", got)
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
	if !tt.HasText("release check 主流程走一遍") {
		t.Fatalf("topic missing: %v", tt.Texts())
	}
}
