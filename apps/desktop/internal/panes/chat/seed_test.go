package chat

import (
	"context"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// quietClient has no event stream, as a freshly attached real session before
// any event arrives.
type quietClient struct{}

func (quietClient) Send(context.Context, protocol.Command) error { return nil }
func (quietClient) Events() <-chan protocol.Event                { return nil }
func (quietClient) Snapshot(context.Context) (protocol.EventSessionSnapshot, error) {
	return protocol.EventSessionSnapshot{}, nil
}
func (quietClient) Reconnect(context.Context) error { return nil }
func (quietClient) Status() client.CoreStatus {
	return client.CoreStatus{State: client.StateConnected}
}

func snapshotAt(seq int, text string) protocol.SessionSnapshot {
	turn := "turn-1"
	return protocol.SessionSnapshot{
		Seq: seq,
		Messages: []protocol.Message{{
			Id:        "msg-1",
			SessionId: "session-1",
			Role:      protocol.MessageRoleAssistant,
			TurnId:    &turn,
			CreatedAt: time.Unix(1, 0),
			Parts: []protocol.MessagePart{{
				Id:   "part-1",
				Text: new(text),
				Type: protocol.MessagePartTypeText,
			}},
		}},
		Tools: []protocol.Tool{{
			Id:        "tool-1",
			Name:      "bash",
			SessionId: "session-1",
			Status:    protocol.ToolStatusCompleted,
			Input:     &map[string]interface{}{"command": "echo hi"},
			Result: &map[string]interface{}{
				"content": []interface{}{map[string]interface{}{"type": "text", "text": "hi\n"}},
			},
			StartedAt: time.Unix(1, 0),
		}},
		UiRequests: []protocol.UiRequest{{
			Id:        "ui-1",
			SessionId: "session-1",
			Method:    protocol.UiMethodConfirm,
			Title:     "允许读取文件吗？",
			CreatedAt: time.Unix(1, 0),
		}},
	}
}

func TestSeedSnapshotWithoutEvents(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	if !pane.Seed(snapshotAt(4, "恢复的回复")) {
		t.Fatal("Seed returned false for an empty transcript")
	}
	if pane.lastSeq != 4 {
		t.Fatalf("lastSeq = %d", pane.lastSeq)
	}
	tt := ui.NewTester(pane.View, 800, 600)
	for _, want := range []string{"恢复的回复", "bash", "$ echo hi", "hi", "completed", "允许读取文件吗？"} {
		if !tt.HasText(want) {
			t.Fatalf("texts %q missing %q", tt.Texts(), want)
		}
	}
}

func TestSeedDoesNotDuplicateOrMoveBack(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	first := snapshotAt(4, "第一次")
	if !pane.Seed(first) {
		t.Fatal("first Seed false")
	}
	before := len(pane.entries)
	if pane.Seed(first) {
		t.Fatal("same snapshot seeded twice")
	}
	if len(pane.entries) != before {
		t.Fatalf("entries = %d, want %d", len(pane.entries), before)
	}
	older := snapshotAt(3, "旧快照")
	if pane.Seed(older) {
		t.Fatal("older snapshot seeded")
	}
	if pane.lastSeq != 4 {
		t.Fatalf("lastSeq = %d, want 4", pane.lastSeq)
	}
	ahead := snapshotAt(5, "更新的快照")
	if !pane.Seed(ahead) {
		t.Fatal("ahead Seed false")
	}
	if len(pane.entries) != before {
		t.Fatalf("replaced entries = %d, want %d", len(pane.entries), before)
	}
	tt := ui.NewTester(pane.View, 800, 600)
	if tt.HasText("第一次") {
		t.Fatalf("old transcript still shown: %q", tt.Texts())
	}
	if !tt.HasText("更新的快照") {
		t.Fatalf("texts %q missing new snapshot", tt.Texts())
	}
}

func TestSeedInterleavesToolsByTimestamp(t *testing.T) {
	t1 := time.Unix(10, 0)
	t2 := time.Unix(20, 0)
	t3 := time.Unix(30, 0)
	textUser, textAssistant := "run it", "done"
	snapshot := protocol.SessionSnapshot{
		Seq: 3,
		Messages: []protocol.Message{
			{Id: "u", SessionId: "s", Role: protocol.MessageRoleUser, CreatedAt: t1,
				Parts: []protocol.MessagePart{{Id: "u1", Type: protocol.MessagePartTypeText, Text: &textUser}}},
			{Id: "a", SessionId: "s", Role: protocol.MessageRoleAssistant, CreatedAt: t3,
				Parts: []protocol.MessagePart{{Id: "a1", Type: protocol.MessagePartTypeText, Text: &textAssistant}}},
		},
		Tools: []protocol.Tool{{
			Id: "tool", SessionId: "s", Name: "bash", Status: protocol.ToolStatusCompleted, StartedAt: t2,
		}},
	}
	entries := snapshotEntries(snapshot)
	if len(entries) != 3 {
		t.Fatalf("entries = %d, want 3: %+v", len(entries), entries)
	}
	if entries[0].kind != entryUser || entries[1].kind != entryTool || entries[2].kind != entryAssistant {
		t.Fatalf("order = %v, %v, %v; want user, tool, assistant", entries[0].kind, entries[1].kind, entries[2].kind)
	}
}
