package omp

import (
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestSubagentFramesBecomeWorkspaceEvents(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	_ = waitFrameType(t, outbound, "get_state")
	_ = waitFrameType(t, outbound, "set_ask_dialog")
	_ = waitFrameType(t, outbound, "set_subagent_subscription")

	frames := [][]byte{
		[]byte(`{"type":"subagent_lifecycle","payload":{"id":"agent-1","index":0,"agent":"scout","status":"started","task":"inspect"}}`),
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
}
