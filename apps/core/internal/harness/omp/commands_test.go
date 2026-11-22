package omp

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestSendModelAndThinkingFrames(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, _, outbound := newTestProcess(t, lines[0].Frame)
	process.modelProvider = "magpie"

	var modelCmd protocol.Command
	if err := modelCmd.FromCommandModelSet(protocol.CommandModelSet{
		Id: "m1", ProtocolVersion: protocol.V1, SessionId: "s-test",
		Model: "auto/deepseek-v4.1-flash", Type: protocol.CommandTypeModelSet,
	}); err != nil {
		t.Fatal(err)
	}
	if err := process.Send(context.Background(), modelCmd); err != nil {
		t.Fatal(err)
	}
	frame := waitFrameType(t, outbound, "set_model")
	if frame["type"] != "set_model" || frame["provider"] != "magpie" ||
		frame["modelId"] != "auto/deepseek-v4.1-flash" || frame["model"] != nil {
		t.Fatalf("model frame = %v", frame)
	}

	var thinkingCmd protocol.Command
	if err := thinkingCmd.FromCommandThinkingSet(protocol.CommandThinkingSet{
		Id: "t1", ProtocolVersion: protocol.V1, SessionId: "s-test",
		Level: protocol.ThinkingLevelHigh, Type: protocol.CommandTypeThinkingSet,
	}); err != nil {
		t.Fatal(err)
	}
	if err := process.Send(context.Background(), thinkingCmd); err != nil {
		t.Fatal(err)
	}
	frame = waitFrameType(t, outbound, "set_thinking_level")
	if frame["type"] != "set_thinking_level" || frame["level"] != "high" {
		t.Fatalf("thinking frame = %v", frame)
	}

	var renameCmd protocol.Command
	if err := renameCmd.FromCommandSessionRename(protocol.CommandSessionRename{
		Id: "n1", ProtocolVersion: protocol.V1, SessionId: "s-test",
		Title: "Sidebar layout", Type: protocol.CommandTypeSessionRename,
	}); err != nil {
		t.Fatal(err)
	}
	if err := process.Send(context.Background(), renameCmd); err != nil {
		t.Fatal(err)
	}
	frame = waitFrameType(t, outbound, "set_session_name")
	if frame["name"] != "Sidebar layout" {
		t.Fatalf("rename frame = %v", frame)
	}

	var bad protocol.Command
	if err := bad.FromCommandModelSet(protocol.CommandModelSet{
		Id: "m2", ProtocolVersion: protocol.V1, SessionId: "s-test",
		Model: "no-provider", Type: protocol.CommandTypeModelSet,
	}); err != nil {
		t.Fatal(err)
	}
	process.modelProvider = ""
	if err := process.Send(context.Background(), bad); err == nil {
		t.Fatal("model without provider succeeded")
	}
}

func waitFrameType(t *testing.T, outbound <-chan json.RawMessage, want string) map[string]interface{} {
	t.Helper()
	for i := 0; i < 10; i++ {
		frame := waitOutbound(t, outbound)
		if frame["type"] == want {
			return frame
		}
	}
	t.Fatalf("no %s frame", want)
	return nil
}
