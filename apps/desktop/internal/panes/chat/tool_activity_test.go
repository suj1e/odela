package chat

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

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
