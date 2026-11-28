package omp

import (
	"context"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestHostToolCallEmitsWorkspaceEvent(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	for range 4 {
		_ = waitOutbound(t, outbound)
	}
	process.cwd = "/tmp/work"
	frame := []byte(`{"type":"host_tool_call","id":"host-1","toolName":"read_file","arguments":{"path":"README.md"}}`)
	if _, err := input.Write(append(frame, '\n')); err != nil {
		t.Fatal(err)
	}
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeHostToolRequested)
	})
	requested, err := events[len(events)-1].AsEventHostToolRequested()
	if err != nil {
		t.Fatal(err)
	}
	if requested.Request.RequestId != "host-1" || requested.Request.ToolName != "read_file" ||
		requested.Request.Cwd != "/tmp/work" || requested.Request.Arguments["path"] != "README.md" {
		t.Fatalf("request = %+v", requested.Request)
	}
}

func TestHostToolResultWritesFrame(t *testing.T) {
	process, _, outbound := newTestProcess(t, loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")[0].Frame)
	for range 4 {
		_ = waitOutbound(t, outbound)
	}
	content := []protocol.HostContent{{Type: "text", Text: "hello"}}
	if err := process.RespondHostTool(context.Background(), protocol.CommandHostToolResult{
		RequestId: "host-1", Content: content,
	}); err != nil {
		t.Fatal(err)
	}
	frame := waitFrameType(t, outbound, "host_tool_result")
	if frame["id"] != "host-1" || frame["isError"] != nil {
		t.Fatalf("frame = %v", frame)
	}
	result, ok := frame["result"].(map[string]interface{})
	if !ok {
		t.Fatalf("result = %v", frame["result"])
	}
	items, ok := result["content"].([]interface{})
	if !ok || len(items) != 1 {
		t.Fatalf("content = %v", result["content"])
	}
}
