package pi

import (
	"context"
	"io"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/harness/ndjson"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestSendEncodesCommands(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	collector := &writeCollector{}
	process.writer = ndjson.NewWriter(collector, 0)

	prompt := command(t, `{"id":"p1","type":"prompt","protocolVersion":"1","sessionId":"session-test","text":"hello"}`)
	if err := process.Send(context.Background(), prompt); err != nil {
		t.Fatalf("send prompt: %v", err)
	}
	abort := command(t, `{"id":"a1","type":"abort","protocolVersion":"1","sessionId":"session-test"}`)
	if err := process.Send(context.Background(), abort); err != nil {
		t.Fatalf("send abort: %v", err)
	}
	response := command(t, `{"id":"r1","type":"ui.response","protocolVersion":"1","sessionId":"session-test","requestId":"ui-1","action":"submit","answer":{"value":"Approve"}}`)
	if err := process.Send(context.Background(), response); err != nil {
		t.Fatalf("send ui.response: %v", err)
	}

	frames := collector.frames(t)
	if len(frames) != 3 {
		t.Fatalf("frames = %d, want 3: %v", len(frames), frames)
	}
	if frames[0]["type"] != "prompt" || frames[0]["message"] != "hello" || frames[0]["id"] != "p1" {
		t.Fatalf("prompt frame = %v", frames[0])
	}
	if frames[1]["type"] != "abort" || frames[1]["id"] != "a1" {
		t.Fatalf("abort frame = %v", frames[1])
	}
	if frames[2]["type"] != "extension_ui_response" || frames[2]["id"] != "ui-1" || frames[2]["value"] != "Approve" {
		t.Fatalf("ui response frame = %v", frames[2])
	}

	model := command(t, `{"id":"m1","type":"model.set","protocolVersion":"1","sessionId":"session-test","model":"auto/deepseek"}`)
	if err := process.Send(context.Background(), model); err != nil {
		t.Fatalf("model.set: %v", err)
	}
	thinking := command(t, `{"id":"t1","type":"thinking.set","protocolVersion":"1","sessionId":"session-test","level":"high"}`)
	if err := process.Send(context.Background(), thinking); err != nil {
		t.Fatalf("thinking.set: %v", err)
	}
	frames = collector.frames(t)
	if len(frames) != 5 {
		t.Fatalf("frames = %d, want 5: %v", len(frames), frames)
	}
	if frames[3]["type"] != "set_model" || frames[3]["provider"] != "auto" || frames[3]["modelId"] != "deepseek" {
		t.Fatalf("model frame = %v", frames[3])
	}
	if frames[4]["type"] != "set_thinking_level" || frames[4]["level"] != "high" {
		t.Fatalf("thinking frame = %v", frames[4])
	}

	bad := command(t, `{"id":"m2","type":"model.set","protocolVersion":"1","sessionId":"session-test","model":"x"}`)
	if err := process.Send(context.Background(), bad); err == nil {
		t.Fatal("model.set without provider succeeded")
	}
}

func TestCapabilitiesAndIdentity(t *testing.T) {
	adapter := New(Config{})
	if adapter.ID() != protocol.HarnessIdPi {
		t.Fatalf("id = %q, want pi", adapter.ID())
	}
	capabilities := adapter.Capabilities()
	if !capabilities.SupportsUI(protocol.UiMethodSelect) || !capabilities.SupportsUI(protocol.UiMethodEditor) {
		t.Fatalf("ui capabilities = %v", capabilities.UI)
	}
	if capabilities.SupportsUI(protocol.UiMethodAsk) {
		t.Fatalf("ask is not a Pi 1.6.0 dialog: %v", capabilities.UI)
	}
	if !capabilities.Commands {
		t.Fatal("commands capability must be true once get_commands is handled")
	}
	if capabilities.CommandOutput {
		t.Fatal("Pi has no command output stream")
	}
	if !capabilities.Resume {
		t.Fatal("resume capability must be true")
	}
	launch, err := adapter.launch(harness.SpawnInput{Cwd: "/tmp", Model: "claude-sonnet", SessionFile: "/tmp/session.json"})
	if err != nil {
		t.Fatalf("launch: %v", err)
	}
	want := []string{"--mode", "rpc", "--model", "claude-sonnet", "--session", "/tmp/session.json"}
	if len(launch.args) < len(want) || strings.Join(launch.args[:len(want)], " ") != strings.Join(want, " ") {
		t.Fatalf("args = %v, want prefix %v", launch.args, want)
	}
}
