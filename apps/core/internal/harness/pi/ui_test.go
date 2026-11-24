package pi

import (
	"context"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func pendingUI(process *Process, id string) {
	process.pending[id] = protocol.UiRequest{Id: id, SessionId: process.sessionID}
}

func TestConfirmResponseUsesTopLevelConfirmed(t *testing.T) {
	process, collector := newWritableProcess(t)
	pendingUI(process, "ui-1")
	response := command(t, `{"id":"r1","type":"ui.response","protocolVersion":"1","sessionId":"session-test","requestId":"ui-1","action":"submit","answer":{"confirmed":true}}`)
	if err := process.Send(context.Background(), response); err != nil {
		t.Fatalf("ui.response: %v", err)
	}
	frames := collector.frames(t)
	if len(frames) != 1 {
		t.Fatalf("frames = %v", frames)
	}
	frame := frames[0]
	if frame["type"] != "extension_ui_response" || frame["id"] != "ui-1" {
		t.Fatalf("frame = %v", frame)
	}
	if frame["confirmed"] != true {
		t.Fatalf("confirmed = %v, want true", frame["confirmed"])
	}
	if _, exists := frame["value"]; exists {
		t.Fatalf("confirm frame carried value: %v", frame)
	}

	events := drain(process)
	assertEventTypes(t, events, []string{"ui.resolved"})
	resolved, err := events[0].AsEventUiResolved()
	if err != nil {
		t.Fatal(err)
	}
	if resolved.Resolution != protocol.UiResolutionAnswered {
		t.Fatalf("resolution = %q", resolved.Resolution)
	}
}

func TestCancelResponseUsesTopLevelCancelled(t *testing.T) {
	process, collector := newWritableProcess(t)
	pendingUI(process, "ui-1")
	response := command(t, `{"id":"r1","type":"ui.response","protocolVersion":"1","sessionId":"session-test","requestId":"ui-1","action":"cancel"}`)
	if err := process.Send(context.Background(), response); err != nil {
		t.Fatalf("ui.response: %v", err)
	}
	frame := collector.frames(t)[0]
	if frame["cancelled"] != true {
		t.Fatalf("cancelled = %v, want true", frame["cancelled"])
	}
	if _, exists := frame["value"]; exists {
		t.Fatalf("cancel frame carried value: %v", frame)
	}

	events := drain(process)
	assertEventTypes(t, events, []string{"ui.resolved"})
	resolved, err := events[0].AsEventUiResolved()
	if err != nil {
		t.Fatal(err)
	}
	if resolved.Resolution != protocol.UiResolutionCancelled {
		t.Fatalf("resolution = %q", resolved.Resolution)
	}
}

func TestSelectResponseUsesStringValue(t *testing.T) {
	process, collector := newWritableProcess(t)
	pendingUI(process, "ui-1")
	response := command(t, `{"id":"r1","type":"ui.response","protocolVersion":"1","sessionId":"session-test","requestId":"ui-1","action":"submit","answer":{"value":"Allow"}}`)
	if err := process.Send(context.Background(), response); err != nil {
		t.Fatalf("ui.response: %v", err)
	}
	frame := collector.frames(t)[0]
	if frame["value"] != "Allow" {
		t.Fatalf("value = %v, want Allow", frame["value"])
	}
	if _, exists := frame["cancelled"]; exists {
		t.Fatalf("value frame carried cancelled: %v", frame)
	}
}

func TestUIDialogRequestMapsPiFields(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process,
		`{"type":"extension_ui_request","id":"ui-2","method":"confirm","title":"Clear?","message":"All messages will be lost.","timeout":5000}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"turn.started", "ui.requested"})
	requested, err := events[1].AsEventUiRequested()
	if err != nil {
		t.Fatal(err)
	}
	request := requested.Request
	if request.Method != protocol.UiMethodConfirm {
		t.Fatalf("method = %q", request.Method)
	}
	if request.Kind == nil || *request.Kind != protocol.UiKindApproval {
		t.Fatalf("kind = %v", request.Kind)
	}
	if request.Message == nil || *request.Message != "All messages will be lost." {
		t.Fatalf("message = %v", request.Message)
	}
	if request.TimeoutMs == nil || *request.TimeoutMs != 5000 {
		t.Fatalf("timeoutMs = %v", request.TimeoutMs)
	}
}

func TestUIInputMapsPlaceholder(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process,
		`{"type":"extension_ui_request","id":"ui-3","method":"input","title":"Enter a value","placeholder":"type something..."}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"turn.started", "ui.requested"})
	requested, err := events[1].AsEventUiRequested()
	if err != nil {
		t.Fatal(err)
	}
	if requested.Request.DefaultValue == nil || *requested.Request.DefaultValue != "type something..." {
		t.Fatalf("defaultValue = %v", requested.Request.DefaultValue)
	}
	if requested.Request.Kind == nil || *requested.Request.Kind != protocol.UiKindQuestion {
		t.Fatalf("kind = %v", requested.Request.Kind)
	}
}

func TestAskIsNotAPiDialog(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process,
		`{"type":"extension_ui_request","id":"ui-4","method":"ask","title":"Question","options":["a"]}`,
	)
	if events := drain(process); len(events) != 0 {
		t.Fatalf("ask produced events: %v", events)
	}
}
