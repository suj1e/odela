package chat

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func testEvent(t *testing.T, build func(*protocol.Event) error) protocol.Event {
	t.Helper()
	var ev protocol.Event
	if err := build(&ev); err != nil {
		t.Fatalf("event: %v", err)
	}
	return ev
}

func applyTest(p *Pane, ev protocol.Event) {
	p.mu.Lock()
	p.apply(ev)
	p.mu.Unlock()
}

func TestTurnStatusIsOneRunningLine(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()

	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventTurnStarted(protocol.EventTurnStarted{
			Seq: 1, SessionId: "session-1", TurnId: "turn-1",
			Type: protocol.EventTypeTurnStarted,
		})
	}))
	tt := ui.NewTester(pane.View, 800, 600)
	if !tt.HasText("正在运行…") {
		t.Fatalf("texts %q missing running line", tt.Texts())
	}
	if tt.HasText("系统") || tt.HasText("turn-1") {
		t.Fatalf("turn debug row leaked: %q", tt.Texts())
	}

	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventTurnSettled(protocol.EventTurnSettled{
			Seq: 2, SessionId: "session-1", TurnId: "turn-1",
			Status: protocol.TurnStatusCompleted, Type: protocol.EventTypeTurnSettled,
		})
	}))
	tt.Frame()
	if tt.HasText("正在运行…") {
		t.Fatalf("running line stayed after settle: %q", tt.Texts())
	}
	if tt.HasText("回合结束") || tt.HasText("completed") {
		t.Fatalf("turn status became a row: %q", tt.Texts())
	}
}

func TestStatusIntents(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	var got []Status
	pane.SetStatusHandler(func(s Status) { got = append(got, s) })

	if !pane.sendText("hello") {
		t.Fatal("sendText returned false")
	}
	pane.dispatchStatus(testEvent(t, func(e *protocol.Event) error {
		return e.FromEventTurnSettled(protocol.EventTurnSettled{
			Seq: 1, SessionId: "session-1", TurnId: "turn-1",
			Status: protocol.TurnStatusCompleted, Type: protocol.EventTypeTurnSettled,
		})
	}))
	pane.dispatchStatus(testEvent(t, func(e *protocol.Event) error {
		return e.FromEventUiRequested(protocol.EventUiRequested{
			Seq: 2, SessionId: "session-1", Type: protocol.EventTypeUiRequested,
			Request: protocol.UiRequest{Id: "ui-1", Method: protocol.UiMethodConfirm, Title: "允许？"},
		})
	}))
	if len(got) < 3 || got[0] != StatusWorking || got[1] != StatusDone || got[2] != StatusBlocked {
		t.Fatalf("statuses = %v", got)
	}
}

func TestAlertIntents(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	var alerts []Alert
	pane.SetAlertHandler(func(a Alert) { alerts = append(alerts, a) })

	pane.dispatchAlert(testEvent(t, func(e *protocol.Event) error {
		return e.FromEventTurnSettled(protocol.EventTurnSettled{
			Seq: 1, SessionId: "session-1", TurnId: "turn-1",
			Status: protocol.TurnStatusCompleted, Type: protocol.EventTypeTurnSettled,
		})
	}))
	pane.dispatchAlert(testEvent(t, func(e *protocol.Event) error {
		return e.FromEventUiRequested(protocol.EventUiRequested{
			Seq: 2, SessionId: "session-1", Type: protocol.EventTypeUiRequested,
			Request: protocol.UiRequest{Id: "ui-1", Method: protocol.UiMethodConfirm, Title: "允许写入？"},
		})
	}))
	pane.dispatchAlert(testEvent(t, func(e *protocol.Event) error {
		return e.FromEventError(protocol.EventError{
			Seq: 3, SessionId: "session-1", Type: protocol.EventTypeError,
			Error: protocol.Error{Code: protocol.ErrorCodeInternal, Message: "boom"},
		})
	}))
	if len(alerts) != 3 {
		t.Fatalf("alerts = %+v", alerts)
	}
	if alerts[0].Kind != AlertTurnComplete || alerts[1].Kind != AlertApprovalNeeded ||
		alerts[1].Detail != "允许写入？" || alerts[2].Kind != AlertBackgroundFailure ||
		alerts[2].Detail != "boom" {
		t.Fatalf("alerts = %+v", alerts)
	}
}

func TestToolCardShowsCommandOutputAndExpandedInput(t *testing.T) {
	input := map[string]interface{}{"command": "echo hi"}
	result := map[string]interface{}{
		"content": []interface{}{map[string]interface{}{"type": "text", "text": "hello output"}},
	}
	tool := protocol.Tool{
		Id: "tool-1", Name: "bash", SessionId: "session-1",
		Status: protocol.ToolStatusCompleted, Input: &input, Result: &result,
		StartedAt: time.Unix(1, 0),
	}
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventToolCompleted(protocol.EventToolCompleted{
			Seq: 1, SessionId: "session-1", Tool: tool, Type: protocol.EventTypeToolCompleted,
		})
	}))
	tt := ui.NewTester(pane.View, 800, 600)
	for _, want := range []string{"bash", "$ echo hi", "hello output", "completed"} {
		if !tt.HasText(want) {
			t.Fatalf("tool card texts %q missing %q", tt.Texts(), want)
		}
	}
	if tt.HasText("参数") {
		t.Fatalf("expanded params leaked before click: %q", tt.Texts())
	}
	if err := tt.Click("Toggle bash details"); err != nil {
		t.Fatalf("expand tool: %v", err)
	}
	if !tt.HasText("参数") {
		t.Fatalf("tool details did not expand: %q", tt.Texts())
	}
	if err := tt.Click("Toggle bash card"); err != nil {
		t.Fatalf("fold tool: %v", err)
	}
	if tt.HasText("hello output") || tt.HasText("参数") {
		t.Fatalf("folded tool still shows body: %q", tt.Texts())
	}
	if err := tt.Click("Toggle bash card"); err != nil {
		t.Fatalf("unfold tool: %v", err)
	}
	if !tt.HasText("hello output") {
		t.Fatalf("tool did not unfold: %q", tt.Texts())
	}
}

func TestToolRowsShowNameAndStatus(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()

	tool := protocol.Tool{
		Id: "tool-1", Name: "read", SessionId: "session-1",
		Status: protocol.ToolStatusRunning, StartedAt: time.Unix(1, 0),
	}
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventToolStarted(protocol.EventToolStarted{
			Seq: 1, SessionId: "session-1", Tool: tool, Type: protocol.EventTypeToolStarted,
		})
	}))
	tt := ui.NewTester(pane.View, 800, 600)
	if !tt.HasText("read") || !tt.HasText("running") {
		t.Fatalf("running tool row texts %q", tt.Texts())
	}
	if tt.HasText("开始") {
		t.Fatalf("tool start leaked as prose: %q", tt.Texts())
	}

	tool.Status = protocol.ToolStatusCompleted
	completed := time.Unix(2, 0)
	tool.CompletedAt = &completed
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventToolCompleted(protocol.EventToolCompleted{
			Seq: 2, SessionId: "session-1", Tool: tool, Type: protocol.EventTypeToolCompleted,
		})
	}))
	tt.Frame()
	if !tt.HasText("read") || !tt.HasText("completed") {
		t.Fatalf("completed tool row texts %q", tt.Texts())
	}
	if tt.HasText("开始") {
		t.Fatalf("tool completion leaked as prose: %q", tt.Texts())
	}
}

func TestCompletedMessageReplacesDeltas(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()

	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventMessageDelta(protocol.EventMessageDelta{
			Seq: 1, Delta: "hel", MessageId: "m1", Part: protocol.MessageDeltaPartText,
			SessionId: "session-1", TurnId: "t1", Type: protocol.EventTypeMessageDelta,
		})
	}))
	text := "hello world"
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventMessageCompleted(protocol.EventMessageCompleted{
			Seq: 2, SessionId: "session-1", Type: protocol.EventTypeMessageCompleted,
			Message: protocol.Message{
				Id: "m1", SessionId: "session-1", Role: protocol.MessageRoleAssistant,
				CreatedAt: time.Now(),
				Parts: []protocol.MessagePart{{
					Id: "p1", Text: &text, Type: protocol.MessagePartTypeText,
				}},
			},
		})
	}))

	pane.mu.Lock()
	entries := append([]entry(nil), pane.entries...)
	pane.mu.Unlock()
	assistant := 0
	for _, e := range entries {
		if e.kind == entryAssistant {
			assistant++
			if e.text != text {
				t.Fatalf("assistant text = %q, want %q", e.text, text)
			}
		}
	}
	if assistant != 1 {
		t.Fatalf("assistant entries = %d, want 1 (%+v)", assistant, entries)
	}
	tt := ui.NewTester(pane.View, 800, 600)
	if !tt.HasText(text) {
		t.Fatalf("texts %q missing completed text", tt.Texts())
	}
}

func TestUserAndThinkingRendering(t *testing.T) {
	thinking := "先看一下文件"
	answer := "这是回答"
	turn := "t1"
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	pane.Seed(protocol.SessionSnapshot{
		Seq: 3,
		Messages: []protocol.Message{
			{
				Id: "u1", SessionId: "session-1", Role: protocol.MessageRoleUser,
				CreatedAt: time.Now(), Parts: []protocol.MessagePart{{
					Id: "up", Text: new("问题"), Type: protocol.MessagePartTypeText,
				}},
			},
			{
				Id: "a1", SessionId: "session-1", Role: protocol.MessageRoleAssistant,
				TurnId: &turn, CreatedAt: time.Now(),
				Parts: []protocol.MessagePart{
					{Id: "tp", Text: &thinking, Type: protocol.MessagePartTypeThinking},
					{Id: "ap", Text: &answer, Type: protocol.MessagePartTypeText},
				},
			},
		},
	})
	tt := ui.NewTester(pane.View, 800, 600)
	for _, want := range []string{"问题", "这是回答", "思考"} {
		if !tt.HasText(want) {
			t.Fatalf("texts %q missing %q", tt.Texts(), want)
		}
	}
	if tt.HasText("先看一下文件") {
		t.Fatalf("thinking should start collapsed: %q", tt.Texts())
	}
	if err := tt.Click("Toggle thinking 2"); err != nil {
		t.Fatalf("expand thinking: %v", err)
	}
	if !tt.HasText("先看一下文件") {
		t.Fatalf("thinking did not expand: %q", tt.Texts())
	}
	if err := tt.Click("Toggle thinking 2"); err != nil {
		t.Fatalf("collapse thinking: %v", err)
	}
	if tt.HasText("先看一下文件") {
		t.Fatalf("thinking stayed expanded: %q", tt.Texts())
	}
	if tt.HasText("助手") || tt.HasText("你") {
		t.Fatalf("role labels leaked: %q", tt.Texts())
	}
}

func TestRichToolCards(t *testing.T) {
	cases := []struct {
		name  string
		tool  protocol.Tool
		wants []string
	}{
		{
			name: "edit diff",
			tool: protocol.Tool{Id: "edit-1", Name: "edit", Status: protocol.ToolStatusCompleted,
				Input: &map[string]interface{}{"path": "hello.py", "old_string": "print(1)", "new_string": "print(2)"}},
			wants: []string{"hello.py", "修改前", "print(1)", "修改后", "print(2)", "查看完整 diff"},
		},
		{
			name: "todo list",
			tool: protocol.Tool{Id: "todo-1", Name: "todo", Status: protocol.ToolStatusCompleted,
				Result: &map[string]interface{}{"details": map[string]interface{}{"phases": []interface{}{
					map[string]interface{}{"name": "实现", "tasks": []interface{}{
						map[string]interface{}{"content": "写表单", "status": "completed"},
						map[string]interface{}{"content": "补测试", "status": "in_progress"},
					}},
				}}}},
			wants: []string{"实现", "写表单", "补测试"},
		},
		{
			name: "task agents",
			tool: protocol.Tool{Id: "task-1", Name: "task", Status: protocol.ToolStatusRunning,
				Input: &map[string]interface{}{"tasks": []interface{}{
					map[string]interface{}{"name": "reviewer", "agent": "scout", "task": "检查表单"},
				}}},
			wants: []string{"reviewer", "scout", "检查表单"},
		},
		{
			name: "task results",
			tool: protocol.Tool{Id: "task-2", Name: "task", Status: protocol.ToolStatusCompleted,
				Result: &map[string]interface{}{"details": map[string]interface{}{"results": []interface{}{
					map[string]interface{}{"id": "worker", "agent": "scout", "task": "检查 UI", "output": "done", "exitCode": float64(0),
						"extractedToolData": map[string]interface{}{"task": []interface{}{map[string]interface{}{"results": []interface{}{
							map[string]interface{}{"id": "nested", "agent": "reviewer", "task": "复核", "output": "ok", "exitCode": float64(0)},
						}}}}},
				}}}},
			wants: []string{"worker", "scout", "检查 UI", "completed", "nested", "reviewer", "复核"},
		},
		{
			name: "search count",
			tool: protocol.Tool{Id: "grep-1", Name: "grep", Status: protocol.ToolStatusCompleted,
				Input: &map[string]interface{}{"pattern": "city"}, Result: &map[string]interface{}{
					"content": []interface{}{map[string]interface{}{"type": "text", "text": "a.go:1\nb.go:2"}},
				}},
			wants: []string{"pattern: city", "结果", "2 行", "a.go:1"},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			pane := New(quietClient{}, "session-1")
			defer pane.Close()
			tool := tc.tool
			applyTest(pane, testEvent(t, func(e *protocol.Event) error {
				return e.FromEventToolCompleted(protocol.EventToolCompleted{
					Seq: 1, SessionId: "session-1", Tool: tool, Type: protocol.EventTypeToolCompleted,
				})
			}))
			tt := ui.NewTester(pane.View, 800, 600)
			for _, want := range tc.wants {
				if !tt.HasText(want) {
					t.Fatalf("texts %q missing %q", tt.Texts(), want)
				}
			}
		})
	}
}

func TestTodoPopoverShowsGlobalState(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	result := map[string]interface{}{"details": map[string]interface{}{"phases": []interface{}{
		map[string]interface{}{"name": "阶段", "tasks": []interface{}{
			map[string]interface{}{"content": "完成", "status": "completed"},
			map[string]interface{}{"content": "进行中", "status": "in_progress"},
		}},
	}}}
	tool := protocol.Tool{Id: "todo-1", Name: "todo", Status: protocol.ToolStatusCompleted, Result: &result}
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventToolCompleted(protocol.EventToolCompleted{
			Seq: 1, SessionId: "session-1", Tool: tool, Type: protocol.EventTypeToolCompleted,
		})
	}))
	tt := ui.NewTester(pane.View, 800, 600)
	if !tt.HasText("待办 1/2") {
		t.Fatalf("texts %q missing todo count", tt.Texts())
	}
	if err := tt.Click("待办 1/2"); err != nil {
		t.Fatalf("open todo: %v", err)
	}
	for _, want := range []string{"阶段", "完成", "进行中"} {
		if !tt.HasText(want) {
			t.Fatalf("todo popover %q missing %q", tt.Texts(), want)
		}
	}
}

func TestFileToolOpensPath(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	var opened string
	pane.SetFileHandler(func(path string) { opened = path })
	input := map[string]interface{}{"path": "hello.py"}
	tool := protocol.Tool{Id: "read-1", Name: "read", Status: protocol.ToolStatusCompleted, Input: &input}
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventToolCompleted(protocol.EventToolCompleted{
			Seq: 1, SessionId: "session-1", Tool: tool, Type: protocol.EventTypeToolCompleted,
		})
	}))
	tt := ui.NewTester(pane.View, 800, 600)
	if err := tt.Click("打开文件"); err != nil {
		t.Fatalf("open file: %v", err)
	}
	if opened != "hello.py" {
		t.Fatalf("opened = %q", opened)
	}
}

func TestDiffHunkSaveWritesReviewedText(t *testing.T) {
	path := filepath.Join(t.TempDir(), "note.txt")
	if err := os.WriteFile(path, []byte("before"), 0o600); err != nil {
		t.Fatal(err)
	}
	input := map[string]interface{}{"path": path, "old_string": "before", "new_string": "after"}
	result := map[string]interface{}{"details": map[string]interface{}{
		"path": path, "oldText": "before", "newText": "after", "diff": "-before\n+after",
	}}
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	tool := protocol.Tool{Id: "edit-1", Name: "edit", Status: protocol.ToolStatusCompleted, Input: &input, Result: &result}
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventToolCompleted(protocol.EventToolCompleted{
			Seq: 1, SessionId: "session-1", Tool: tool, Type: protocol.EventTypeToolCompleted,
		})
	}))
	tt := ui.NewTester(pane.View, 800, 600)
	if err := tt.Click("查看完整 diff"); err != nil {
		t.Fatalf("open diff: %v", err)
	}
	if err := tt.Click("保存修改"); err != nil {
		t.Fatalf("save diff: %v", err)
	}
	got, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != "after" {
		t.Fatalf("saved = %q, want after", got)
	}
}

func TestBrowserToolOpensPaneURL(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	var opened string
	pane.SetBrowserHandler(func(url string) { opened = url })
	input := map[string]interface{}{"url": "https://example.com"}
	tool := protocol.Tool{Id: "browser-1", Name: "browser", Status: protocol.ToolStatusCompleted, Input: &input}
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventToolCompleted(protocol.EventToolCompleted{
			Seq: 1, SessionId: "session-1", Tool: tool, Type: protocol.EventTypeToolCompleted,
		})
	}))
	tt := ui.NewTester(pane.View, 800, 600)
	if err := tt.Click("在浏览器打开"); err != nil {
		t.Fatalf("open browser: %v", err)
	}
	if opened != "https://example.com" {
		t.Fatalf("opened = %q", opened)
	}
}

func TestSubagentEventFeedsActivity(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	updated := protocol.Subagent{
		Id: "agent-1", Agent: "scout", Status: protocol.SubagentStatusRunning,
		Task: new("inspect"), UpdatedAt: time.Now(),
	}
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventSubagentUpdated(protocol.EventSubagentUpdated{
			Seq: 1, SessionId: "session-1", Subagent: updated, Type: protocol.EventTypeSubagentUpdated,
		})
	}))
	rows := pane.Subagents()
	if len(rows) != 1 || rows[0].ID != "agent-1" || rows[0].Status != "running" || rows[0].Task != "inspect" {
		t.Fatalf("subagents = %+v", rows)
	}
}

func TestJobsHideSettledAsyncTask(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	result := map[string]interface{}{"details": map[string]interface{}{"async": map[string]interface{}{
		"jobId": "DirScout", "state": "running", "type": "task",
	}}}
	tool := protocol.Tool{Id: "task-1", Name: "task", Status: protocol.ToolStatusCompleted, Result: &result}
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventToolCompleted(protocol.EventToolCompleted{
			Seq: 1, SessionId: "session-1", Tool: tool, Type: protocol.EventTypeToolCompleted,
		})
	}))
	pane.mu.Lock()
	pane.subagents["DirScout"] = protocol.Subagent{Id: "DirScout", Agent: "scout", Status: protocol.SubagentStatusCompleted}
	pane.mu.Unlock()
	if jobs := pane.Jobs(); len(jobs) != 0 {
		t.Fatalf("settled async job still listed: %+v", jobs)
	}
}
