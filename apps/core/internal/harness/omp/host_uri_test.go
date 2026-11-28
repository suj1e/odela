package omp

import (
	"context"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestHostURIRequestEmitsWorkspaceEvent(t *testing.T) {
	process, input, outbound := newTestProcess(t, loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")[0].Frame)
	for range 4 {
		_ = waitOutbound(t, outbound)
	}
	process.cwd = "/tmp/work"
	frame := []byte(`{"type":"host_uri_request","id":"uri-1","operation":"read","url":"workspace://README.md"}`)
	if _, err := input.Write(append(frame, '\n')); err != nil {
		t.Fatal(err)
	}
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeHostUriRequested)
	})
	requested, err := events[len(events)-1].AsEventHostUriRequested()
	if err != nil {
		t.Fatal(err)
	}
	if requested.Request.RequestId != "uri-1" || requested.Request.Operation != protocol.Read ||
		requested.Request.Url != "workspace://README.md" || requested.Request.Cwd != "/tmp/work" {
		t.Fatalf("request = %+v", requested.Request)
	}
}

func TestHostURIResultWritesFrame(t *testing.T) {
	process, _, outbound := newTestProcess(t, loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")[0].Frame)
	for range 4 {
		_ = waitOutbound(t, outbound)
	}
	content := "hello"
	if err := process.RespondHostURI(context.Background(), protocol.CommandHostUriResult{
		RequestId: "uri-1", Content: &content,
	}); err != nil {
		t.Fatal(err)
	}
	frame := waitFrameType(t, outbound, "host_uri_result")
	if frame["id"] != "uri-1" || frame["content"] != "hello" {
		t.Fatalf("frame = %v", frame)
	}
}
