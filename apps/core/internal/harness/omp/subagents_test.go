package omp

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestSubagentFramesBecomeWorkspaceEvents(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	_ = waitFrameType(t, outbound, "get_state")
	_ = waitFrameType(t, outbound, "set_ask_dialog")
	_ = waitFrameType(t, outbound, "set_subagent_subscription")
	_ = waitFrameType(t, outbound, "get_available_commands")

	frames := [][]byte{
		[]byte(`{"type":"subagent_lifecycle","payload":{"id":"agent-1","index":0,"agent":"scout","status":"started","task":"inspect","parentToolCallId":"call-parent"}}`),
		[]byte(`{"type":"subagent_progress","payload":{"index":0,"agent":"scout","task":"inspect","progress":{"id":"agent-1","status":"running","currentTool":"read","currentToolIntent":"read files","currentToolArgs":"hello.go","tokens":12}}}`),
	}
	for _, frame := range frames {
		if _, err := input.Write(append(frame, '\n')); err != nil {
			t.Fatalf("feed subagent: %v", err)
		}
	}
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeSubagentUpdated)
	})
	updated, err := events[len(events)-1].AsEventSubagentUpdated()
	if err != nil {
		t.Fatal(err)
	}
	if updated.Subagent.Id != "agent-1" || updated.Subagent.Status != protocol.SubagentStatusRunning {
		t.Fatalf("subagent = %+v", updated.Subagent)
	}
	if updated.Subagent.ParentToolCallId == nil || *updated.Subagent.ParentToolCallId != "call-parent" {
		t.Fatalf("parentToolCallId = %+v", updated.Subagent.ParentToolCallId)
	}
	if updated.Subagent.ParentToolId == nil || !strings.HasPrefix(*updated.Subagent.ParentToolId, "tool-") {
		t.Fatalf("parentToolId = %+v", updated.Subagent.ParentToolId)
	}
}

func TestSubagentMessagesRoundTrip(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	_ = waitFrameType(t, outbound, "get_state")
	_ = waitFrameType(t, outbound, "set_ask_dialog")
	_ = waitFrameType(t, outbound, "set_subagent_subscription")
	_ = waitFrameType(t, outbound, "get_available_commands")

	type result struct {
		messages []protocol.Message
		next     int
		err      error
	}
	done := make(chan result, 1)
	go func() {
		messages, next, err := process.SubagentMessages(context.Background(), "agent-1", "", 0)
		done <- result{messages: messages, next: next, err: err}
	}()
	request := waitFrameType(t, outbound, "get_subagent_messages")
	id, _ := request["id"].(string)
	response := []byte(`{"id":"` + id + `","type":"response","command":"get_subagent_messages","success":true,"data":{"messages":[{"role":"assistant","content":[{"type":"text","text":"child hello"},{"type":"toolCall","id":"child-1","name":"bash","arguments":{"command":"ls"}}],"timestamp":1}],"nextByte":42}}`)
	if _, err := input.Write(append(response, '\n')); err != nil {
		t.Fatal(err)
	}
	got := <-done
	if got.err != nil || len(got.messages) != 1 || got.messages[0].Parts[0].Text == nil || *got.messages[0].Parts[0].Text != "child hello" || got.next != 42 {
		t.Fatalf("subagent messages = %+v", got)
	}
	toolPart := got.messages[0].Parts[1]
	if toolPart.ToolName == nil || *toolPart.ToolName != "bash" || toolPart.ToolArgs == nil || *toolPart.ToolArgs != `{"command":"ls"}` {
		t.Fatalf("tool part = %+v", toolPart)
	}
}

func TestAvailableCommandsBecomeCatalogEvent(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	_ = waitFrameType(t, outbound, "get_state")
	_ = waitFrameType(t, outbound, "set_ask_dialog")
	_ = waitFrameType(t, outbound, "set_subagent_subscription")
	_ = waitFrameType(t, outbound, "get_available_commands")
	frame := []byte(`{"type":"available_commands_update","commands":[{"name":"compact","source":"builtin","description":"Compact context"},{"name":"review","source":"skill","aliases":["r"]}]}`)
	if _, err := input.Write(append(frame, '\n')); err != nil {
		t.Fatal(err)
	}
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeCommandsUpdated)
	})
	updated, err := events[len(events)-1].AsEventCommandsUpdated()
	if err != nil {
		t.Fatal(err)
	}
	if len(updated.Commands) != 2 || updated.Commands[0].Name != "compact" || updated.Commands[1].Name != "review" {
		t.Fatalf("commands = %+v", updated.Commands)
	}
}

func TestReadSubagentTranscriptFromNativeFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "child.jsonl")
	lines := strings.Join([]string{
		`{"type":"title","title":"child"}`,
		`{"type":"message","id":"m1","message":{"role":"assistant","content":[{"type":"text","text":"child hello"}]}}`,
		`{"type":"message","id":"m2","message":{"role":"user","content":[{"type":"text","text":"follow up"}]}}`,
		"",
	}, "\n")
	if err := os.WriteFile(path, []byte(lines), 0o600); err != nil {
		t.Fatal(err)
	}
	messages, next, err := readSubagentTranscript("parent", path, 0)
	if err != nil {
		t.Fatal(err)
	}
	if len(messages) != 2 || messages[0].Parts[0].Text == nil || *messages[0].Parts[0].Text != "child hello" {
		t.Fatalf("messages = %+v", messages)
	}
	if next != len(lines) {
		t.Fatalf("next = %d, want %d", next, len(lines))
	}
	messages, next, err = readSubagentTranscript("parent", path, next)
	if err != nil || len(messages) != 0 || next != len(lines) {
		t.Fatalf("tail messages=%+v next=%d err=%v", messages, next, err)
	}
}
