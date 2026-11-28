package omp

import (
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestExtensionErrorMapsToWorkspaceError(t *testing.T) {
	process, input, _ := newTestProcess(t, loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")[0].Frame)
	frame := []byte(`{"type":"extension_error","extensionPath":"/opt/ext.ts","event":"tool_call","error":"boom"}`)
	if _, err := input.Write(append(frame, '\n')); err != nil {
		t.Fatalf("feed extension error: %v", err)
	}
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeError)
	})
	failure, err := events[len(events)-1].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"/opt/ext.ts", "tool_call", "boom"} {
		if !strings.Contains(failure.Error.Message, want) {
			t.Fatalf("error %q missing %q", failure.Error.Message, want)
		}
	}
	if failure.Error.Retryable {
		t.Fatal("extension errors must not be retryable")
	}
}

func TestErrorNoticeMapsToWorkspaceError(t *testing.T) {
	process, input, _ := newTestProcess(t, loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")[0].Frame)
	frame := []byte(`{"type":"notice","level":"error","message":"could not save side question","source":"btw-history"}`)
	if _, err := input.Write(append(frame, '\n')); err != nil {
		t.Fatalf("feed notice: %v", err)
	}
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeError)
	})
	failure, err := events[len(events)-1].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(failure.Error.Message, "btw-history") || !strings.Contains(failure.Error.Message, "could not save side question") {
		t.Fatalf("notice message = %q", failure.Error.Message)
	}
	if failure.Error.Retryable {
		t.Fatal("notices must not be retryable")
	}
}

func TestInfoNoticeIsVisibleWithoutBecomingAnError(t *testing.T) {
	process, input, _ := newTestProcess(t, loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")[0].Frame)
	frame := []byte(`{"type":"notice","level":"info","message":"extension loaded","source":"xdev"}`)
	if _, err := input.Write(append(frame, '\n')); err != nil {
		t.Fatalf("feed notice: %v", err)
	}
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeCommandOutput)
	})
	output, err := events[len(events)-1].AsEventCommandOutput()
	if err != nil {
		t.Fatal(err)
	}
	if output.Text != "xdev: extension loaded" {
		t.Fatalf("notice text = %q", output.Text)
	}
	if errors := byType(t, events, "error"); len(errors) != 0 {
		t.Fatalf("info notice became an error: %+v", errors)
	}
}
