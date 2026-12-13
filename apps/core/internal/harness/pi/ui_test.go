package pi

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"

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
	if requested.Request.Placeholder == nil || *requested.Request.Placeholder != "type something..." {
		t.Fatalf("placeholder = %v", requested.Request.Placeholder)
	}
	if requested.Request.DefaultValue != nil {
		t.Fatalf("placeholder leaked into defaultValue: %v", requested.Request.DefaultValue)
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

func TestDuplicateUIResponseWritesOnlyOnce(t *testing.T) {
	process, collector := newWritableProcess(t)
	pendingUI(process, "ui-1")
	response := command(t, `{"id":"r1","type":"ui.response","protocolVersion":"1","sessionId":"session-test","requestId":"ui-1","action":"submit","answer":{"confirmed":true}}`)
	if err := process.Send(context.Background(), response); err != nil {
		t.Fatalf("first response: %v", err)
	}
	if err := process.Send(context.Background(), response); err != nil {
		t.Fatalf("duplicate response: %v", err)
	}
	if frames := collector.frames(t); len(frames) != 1 {
		t.Fatalf("outbound frames = %d, want 1", len(frames))
	}
	events := drain(process)
	assertEventTypes(t, events, []string{"ui.resolved"})
}

func TestUIRequestTimeoutEmitsOnceWithoutResponse(t *testing.T) {
	process, collector := newWritableProcess(t)
	feed(t, process,
		`{"type":"extension_ui_request","id":"ui-timeout","method":"confirm","title":"Approve?","timeout":20}`,
	)
	// Consume the initial turn/ui.requested events.
	_ = drain(process)
	deadline := time.After(2 * time.Second)
	for {
		select {
		case event := <-process.events:
			resolved, err := event.AsEventUiResolved()
			if err != nil {
				t.Fatal(err)
			}
			if resolved.RequestId != "ui-timeout" || resolved.Resolution != protocol.UiResolutionTimeout {
				t.Fatalf("resolved = %+v", resolved)
			}
			if resolved.Answer != nil {
				t.Fatalf("timeout carried answer: %v", resolved.Answer)
			}
			if frames := collector.frames(t); len(frames) != 0 {
				t.Fatalf("timeout wrote outbound frames: %v", frames)
			}
			return
		case <-deadline:
			t.Fatal("timeout did not emit ui.resolved")
		}
	}
}

func TestInputAndEditorAnswersAreRedactedFromResolvedEvent(t *testing.T) {
	for _, method := range []protocol.UiRequestMethod{protocol.UiMethodInput, protocol.UiMethodEditor} {
		process, _ := newWritableProcess(t)
		process.pending["ui-redact"] = protocol.UiRequest{
			Id: "ui-redact", SessionId: process.sessionID, Method: method,
		}
		response := command(t, `{"id":"r1","type":"ui.response","protocolVersion":"1","sessionId":"session-test","requestId":"ui-redact","action":"submit","answer":{"value":"secret-value"}}`)
		if err := process.Send(context.Background(), response); err != nil {
			t.Fatalf("%s response: %v", method, err)
		}
		events := drain(process)
		assertEventTypes(t, events, []string{"ui.resolved"})
		resolved, err := events[0].AsEventUiResolved()
		if err != nil {
			t.Fatal(err)
		}
		if resolved.Answer != nil {
			t.Fatalf("%s answer leaked: %v", method, resolved.Answer)
		}
	}
}

func TestOneWayHostEvents(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process,
		`{"type":"extension_ui_request","id":"n1","method":"notify","message":"hi","notifyType":"warning"}`,
		`{"type":"extension_ui_request","id":"s1","method":"setStatus","statusKey":"build","statusText":"running"}`,
		`{"type":"extension_ui_request","id":"w1","method":"setWidget","widgetKey":"build","widgetLines":["one"],"widgetPlacement":"belowEditor"}`,
		`{"type":"extension_ui_request","id":"t1","method":"setTitle","title":"pi - demo"}`,
		`{"type":"extension_ui_request","id":"e1","method":"set_editor_text","text":"draft"}`,
	)
	events := drain(process)
	if len(events) != 5 {
		t.Fatalf("events = %d, want 5", len(events))
	}
	host, err := events[0].AsEventUiHost()
	if err != nil || host.Method != protocol.UiHostNotify || host.Message == nil || *host.Message != "hi" {
		t.Fatalf("notify = %+v err=%v", host, err)
	}
	if host.Level == nil || *host.Level != protocol.UiHostWarning {
		t.Fatalf("level = %v", host.Level)
	}
	status, err := events[1].AsEventUiHost()
	if err != nil || status.Method != protocol.UiHostSetStatus || status.StatusText == nil {
		t.Fatalf("status = %+v err=%v", status, err)
	}
	widget, err := events[2].AsEventUiHost()
	if err != nil || widget.Method != protocol.UiHostSetWidget || widget.WidgetLines == nil || len(*widget.WidgetLines) != 1 {
		t.Fatalf("widget = %+v err=%v", widget, err)
	}
	title, err := events[3].AsEventUiHost()
	if err != nil || title.Method != protocol.UiHostSetTitle || title.Title == nil || *title.Title != "pi - demo" {
		t.Fatalf("title = %+v err=%v", title, err)
	}
	editor, err := events[4].AsEventUiHost()
	if err != nil || editor.Method != protocol.UiHostSetEditorText || editor.Text == nil {
		t.Fatalf("editor = %+v err=%v", editor, err)
	}
}

func TestPi180ExtensionUIFixture(t *testing.T) {
	raw, err := os.ReadFile("testdata/pi-1.8.0-rpc-ui.jsonl")
	if err != nil {
		t.Fatal(err)
	}
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	for _, line := range strings.Split(strings.TrimSpace(string(raw)), "\n") {
		if strings.TrimSpace(line) != "" {
			feed(t, process, line)
		}
	}
	events := drain(process)
	want := []string{
		"ui.host", "ui.host", "ui.host", "turn.started", "ui.requested",
		"ui.host", "ui.requested", "ui.host", "ui.host", "ui.host",
	}
	var got []string
	for _, event := range events {
		typ, _ := event.Discriminator()
		got = append(got, typ)
	}
	t.Logf("events = %v", got)
	if len(events) != len(want) {
		t.Fatalf("events = %d, want %d", len(events), len(want))
	}
	for index, event := range events {
		typ, err := event.Discriminator()
		if err != nil || typ != want[index] {
			t.Fatalf("event %d = %q err=%v, want %q", index, typ, err, want[index])
		}
	}
	input, err := events[4].AsEventUiRequested()
	if err != nil || input.Request.Method != protocol.UiMethodInput {
		t.Fatalf("input request = %+v err=%v", input.Request, err)
	}
	if input.Request.Placeholder == nil || *input.Request.Placeholder != "type something..." {
		t.Fatalf("placeholder = %v", input.Request.Placeholder)
	}
	editor, err := events[6].AsEventUiRequested()
	if err != nil || editor.Request.Method != protocol.UiMethodEditor {
		t.Fatalf("editor request = %+v err=%v", editor.Request, err)
	}
	if editor.Request.DefaultValue == nil || *editor.Request.DefaultValue != "Line 1\nLine 2\nLine 3" {
		t.Fatalf("prefill = %v", editor.Request.DefaultValue)
	}
}

func TestPi110ExtensionUIFixture(t *testing.T) {
	raw, err := os.ReadFile("testdata/pi-1.10.0-rpc-ui.jsonl")
	if err != nil {
		t.Fatal(err)
	}
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	for _, line := range strings.Split(strings.TrimSpace(string(raw)), "\n") {
		if strings.TrimSpace(line) != "" {
			feed(t, process, line)
		}
	}
	events := drain(process)
	var requested []protocol.UiRequest
	hostMethods := map[protocol.EventUiHostMethod]bool{}
	for _, event := range events {
		typ, err := event.Discriminator()
		if err != nil {
			t.Fatal(err)
		}
		switch typ {
		case "turn.started":
		case "ui.requested":
			request, err := event.AsEventUiRequested()
			if err != nil {
				t.Fatal(err)
			}
			requested = append(requested, request.Request)
		case "ui.host":
			host, err := event.AsEventUiHost()
			if err != nil {
				t.Fatal(err)
			}
			hostMethods[host.Method] = true
		default:
			t.Fatalf("unexpected fixture event %q", typ)
		}
	}
	if len(requested) != 4 {
		t.Fatalf("requested = %d, want 4", len(requested))
	}
	if requested[0].Method != protocol.UiMethodConfirm || requested[0].TimeoutMs == nil || *requested[0].TimeoutMs != 5000 {
		t.Fatalf("confirm = %+v", requested[0])
	}
	if requested[1].Method != protocol.UiMethodSelect || requested[1].Options == nil || len(*requested[1].Options) != 2 {
		t.Fatalf("select = %+v", requested[1])
	}
	if requested[2].Method != protocol.UiMethodInput || requested[2].Placeholder == nil || *requested[2].Placeholder != "type here" {
		t.Fatalf("input = %+v", requested[2])
	}
	if requested[3].Method != protocol.UiMethodEditor || requested[3].DefaultValue == nil || *requested[3].DefaultValue != "Line 1\nLine 2" {
		t.Fatalf("editor = %+v", requested[3])
	}
	for _, method := range []protocol.EventUiHostMethod{
		protocol.UiHostNotify,
		protocol.UiHostSetStatus,
		protocol.UiHostSetWidget,
		protocol.UiHostSetTitle,
		protocol.UiHostSetEditorText,
	} {
		if !hostMethods[method] {
			t.Fatalf("host methods missing %s: %v", method, hostMethods)
		}
	}
}

func TestUnknownUiMethodIsCancelled(t *testing.T) {
	process, collector := newWritableProcess(t)
	feed(t, process, `{"type":"extension_ui_request","id":"future-1","method":"futureDialog","title":"Future"}`)
	frames := collector.frames(t)
	if len(frames) != 1 {
		t.Fatalf("frames = %v", frames)
	}
	if frames[0]["type"] != "extension_ui_response" || frames[0]["id"] != "future-1" || frames[0]["cancelled"] != true {
		t.Fatalf("frame = %v", frames[0])
	}
}

func TestHostUiStripsAnsi(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process,
		`{"type":"extension_ui_request","id":"n1","method":"notify","message":"\u001b[31mred\u001b[0m"}`,
		`{"type":"extension_ui_request","id":"s1","method":"setStatus","statusKey":"k","statusText":"\u001b[31mred\u001b[0m"}`,
		`{"type":"extension_ui_request","id":"w1","method":"setWidget","widgetKey":"k","widgetLines":["\u001b[31mred\u001b[0m"]}`,
		`{"type":"extension_ui_request","id":"t1","method":"setTitle","title":"\u001b[31mred\u001b[0m"}`,
	)
	events := drain(process)
	if len(events) != 4 {
		t.Fatalf("events = %d", len(events))
	}
	notify, _ := events[0].AsEventUiHost()
	if notify.Message == nil || *notify.Message != "red" {
		t.Fatalf("notify = %+v", notify)
	}
	status, _ := events[1].AsEventUiHost()
	if status.StatusText == nil || *status.StatusText != "red" {
		t.Fatalf("status = %+v", status)
	}
	widget, _ := events[2].AsEventUiHost()
	if widget.WidgetLines == nil || (*widget.WidgetLines)[0] != "red" {
		t.Fatalf("widget = %+v", widget)
	}
	title, _ := events[3].AsEventUiHost()
	if title.Title == nil || *title.Title != "red" {
		t.Fatalf("title = %+v", title)
	}
}
