package pi

import (
	"encoding/json"
	"fmt"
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

func TestToolErrorPreservesHarnessText(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	feed(t, process,
		`{"type":"tool_execution_end","toolCallId":"call-1","toolName":"bash","isError":true,"result":{"content":[{"type":"text","text":"bash: command not found"}],"details":{"error":"exit 127"}}}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"tool.completed"})
	completed, err := events[0].AsEventToolCompleted()
	if err != nil {
		t.Fatal(err)
	}
	if completed.Tool.Status != protocol.ToolStatusFailed {
		t.Fatalf("status = %q, want failed", completed.Tool.Status)
	}
	if completed.Tool.Error == nil || completed.Tool.Error.Message != "bash: command not found" {
		t.Fatalf("error = %+v, want harness text", completed.Tool.Error)
	}
	if completed.Tool.Result == nil {
		t.Fatal("result must keep the Pi object contract")
	}
}

func TestToolResultBoundsLargePayload(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	huge := strings.Repeat("x", maxToolResultBytes+1024)
	feed(t, process, `{"type":"tool_execution_end","toolCallId":"call-1","toolName":"read","result":{"content":[{"type":"text","text":"`+huge+`"}],"details":{"bytes":`+fmt.Sprint(len(huge))+`}}}`)
	events := drain(process)
	completed, err := events[0].AsEventToolCompleted()
	if err != nil {
		t.Fatal(err)
	}
	if completed.Tool.Result == nil {
		t.Fatal("bounded result must stay an object")
	}
	result := *completed.Tool.Result
	truncated, _ := result["truncated"].(bool)
	if !truncated {
		t.Fatalf("result not marked truncated: %+v", result)
	}
	note, _ := result["note"].(string)
	if !strings.Contains(note, "byte limit") {
		t.Fatalf("note = %q", note)
	}
	encoded, err := json.Marshal(result)
	if err != nil {
		t.Fatal(err)
	}
	if len(encoded) > maxToolResultBytes {
		t.Fatalf("bounded result is %d bytes", len(encoded))
	}
}

func TestToolResultUnwrapsMCPDoubleNesting(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	feed(t, process,
		`{"type":"tool_execution_end","toolCallId":"call-1","toolName":"mcp__github__search","result":{"content":[],"details":{"server":"github","tool":"search"},"structuredContent":{"content":[{"type":"text","text":"repo found"}],"structuredContent":{"repos":["a"]}}}}`,
	)
	events := drain(process)
	completed, err := events[0].AsEventToolCompleted()
	if err != nil {
		t.Fatal(err)
	}
	result := *completed.Tool.Result
	structured, ok := result["structuredContent"].(map[string]interface{})
	if !ok {
		t.Fatalf("structuredContent = %#v", result["structuredContent"])
	}
	if repos, ok := structured["repos"].([]interface{}); !ok || len(repos) != 1 {
		t.Fatalf("nested structuredContent not promoted: %+v", structured)
	}
	content, ok := result["content"].([]interface{})
	if !ok || len(content) != 1 {
		t.Fatalf("nested content not promoted: %+v", result["content"])
	}
}

func TestToolResultLeavesUnidentifiedStructuredContentAlone(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	feed(t, process,
		`{"type":"tool_execution_end","toolCallId":"call-1","toolName":"read","result":{"content":[{"type":"text","text":"plain"}],"structuredContent":{"content":[],"structuredContent":{"keep":true}}}}`,
	)
	events := drain(process)
	completed, err := events[0].AsEventToolCompleted()
	if err != nil {
		t.Fatal(err)
	}
	result := *completed.Tool.Result
	structured, ok := result["structuredContent"].(map[string]interface{})
	if !ok {
		t.Fatalf("structuredContent = %#v", result["structuredContent"])
	}
	nested, ok := structured["structuredContent"].(map[string]interface{})
	if !ok || nested["keep"] != true {
		t.Fatalf("unidentified structuredContent was rewritten: %+v", result)
	}
}
