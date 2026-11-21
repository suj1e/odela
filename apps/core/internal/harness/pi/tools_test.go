package pi

import (
	"io"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestToolLifecycleMapsCancelledOnAbort(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	process.turnID = "turn-1"
	feed(t, process,
		`{"type":"tool_execution_start","toolCallId":"call-1","toolName":"bash","args":{"command":"sleep 45"}}`,
		`{"type":"tool_execution_update","toolCallId":"call-1","toolName":"bash","partialResult":{"content":[{"type":"text","text":"waiting"}]}}`,
	)
	process.aborting = true
	feed(t, process,
		`{"type":"tool_execution_end","toolCallId":"call-1","toolName":"bash","isError":true,"result":{"content":[{"type":"text","text":"Aborted: Cancelled"}]}}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"turn.started", "tool.started", "tool.updated", "tool.completed"})
	completed, err := events[3].AsEventToolCompleted()
	if err != nil {
		t.Fatal(err)
	}
	if completed.Tool.Status != protocol.ToolStatusCancelled {
		t.Fatalf("tool status = %q, want cancelled", completed.Tool.Status)
	}
	if completed.Tool.PartialResult == nil || completed.Tool.Result == nil {
		t.Fatalf("tool results missing: %+v", completed.Tool)
	}
	if completed.Tool.CompletedAt == nil {
		t.Fatal("completedAt missing")
	}
}
