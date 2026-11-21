package pi

import (
	"context"
	"errors"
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

	unsupported := command(t, `{"id":"m1","type":"model.set","protocolVersion":"1","sessionId":"session-test","model":"x"}`)
	if err := process.Send(context.Background(), unsupported); !errors.Is(err, ErrUnsupportedCommand) {
		t.Fatalf("model.set error = %v, want ErrUnsupportedCommand", err)
	}
}

func TestCapabilitiesAndIdentity(t *testing.T) {
	adapter := New(Config{})
	if adapter.ID() != protocol.HarnessIdPi {
		t.Fatalf("id = %q, want pi", adapter.ID())
	}
	capabilities := adapter.Capabilities()
	if !capabilities.SupportsUI(protocol.UiMethodSelect) || !capabilities.SupportsUI(protocol.UiMethodAsk) {
		t.Fatalf("ui capabilities = %v", capabilities.UI)
	}
	if !capabilities.Resume {
		t.Fatal("resume capability must be true")
	}
	args := adapter.args(harness.SpawnInput{Cwd: "/tmp", Model: "claude-sonnet", SessionFile: "/tmp/session.json"})
	want := []string{"--mode", "rpc", "--model", "claude-sonnet", "--session", "/tmp/session.json"}
	if strings.Join(args, " ") != strings.Join(want, " ") {
		t.Fatalf("args = %v, want %v", args, want)
	}
}
