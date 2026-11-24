package pi

import (
	"io"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestAgentSettledSynthesizesTurnSettle(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	process.turnID = "turn-1"
	feed(t, process,
		`{"type":"turn_start"}`,
		`{"type":"message_start","message":{"role":"assistant","content":[],"stopReason":"pending","timestamp":10}}`,
		`{"type":"message_end","message":{"role":"assistant","content":[{"type":"text","text":"done"}],"stopReason":"stop","timestamp":10}}`,
		`{"type":"turn_end"}`,
		`{"type":"agent_end","messages":[],"willRetry":false}`,
		`{"type":"agent_settled","aborted":false}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{
		"turn.started",
		"message.completed",
		"turn.settled",
		"session.settled",
	})
	last := events[len(events)-1]
	settled, err := last.AsEventSessionSettled()
	if err != nil {
		t.Fatal(err)
	}
	if settled.Reason != protocol.SettleReasonIdle {
		t.Fatalf("reason = %q, want idle", settled.Reason)
	}
	turn, err := events[len(events)-2].AsEventTurnSettled()
	if err != nil {
		t.Fatal(err)
	}
	if turn.Status != protocol.TurnStatusCompleted {
		t.Fatalf("turn status = %q, want completed", turn.Status)
	}
}

func TestAbortMapsToAbortedSettle(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	process.turnID = "turn-1"
	feed(t, process,
		`{"type":"turn_start"}`,
		`{"type":"tool_execution_start","toolCallId":"call-1","toolName":"bash","args":{"command":"sleep 45"}}`,
		`{"type":"agent_settled","aborted":true}`,
	)
	process.aborting = true // as Send(abort) would set before the frame
	events := drain(process)
	assertEventTypes(t, events, []string{
		"turn.started",
		"tool.started",
		"turn.settled",
		"session.settled",
	})
	turn, err := events[len(events)-2].AsEventTurnSettled()
	if err != nil {
		t.Fatal(err)
	}
	if turn.Status != protocol.TurnStatusAborted {
		t.Fatalf("turn status = %q, want aborted", turn.Status)
	}
	session, err := events[len(events)-1].AsEventSessionSettled()
	if err != nil {
		t.Fatal(err)
	}
	if session.Reason != protocol.SettleReasonAborted {
		t.Fatalf("session reason = %q, want aborted", session.Reason)
	}
}

func TestErrorMessageMapsToWorkspaceError(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	process.turnID = "turn-1"
	feed(t, process,
		`{"type":"turn_start"}`,
		`{"type":"message_start","message":{"role":"assistant","content":[],"stopReason":"pending","timestamp":20}}`,
		`{"type":"message_end","message":{"role":"assistant","content":[],"stopReason":"error","errorMessage":"410 Model kimi-k2.6 has been deprecated.","timestamp":20}}`,
		`{"type":"agent_end","messages":[{"role":"system","content":"<system prompt>","sections":{"tools":[]},"timestamp":20},{"role":"assistant","content":[],"stopReason":"error","errorMessage":"410 Model kimi-k2.6 has been deprecated.","timestamp":20}],"willRetry":false}`,
		`{"type":"agent_settled","aborted":false}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{
		"turn.started",
		"message.completed",
		"error",
		"turn.settled",
		"session.settled",
	})
	errorEvent, err := events[2].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(errorEvent.Error.Message, "410") {
		t.Fatalf("error message = %q, want 410 detail", errorEvent.Error.Message)
	}
	if errorEvent.Error.HarnessId == nil || *errorEvent.Error.HarnessId != "pi" {
		t.Fatalf("error harnessId = %v, want pi", errorEvent.Error.HarnessId)
	}
	turn, err := events[3].AsEventTurnSettled()
	if err != nil {
		t.Fatal(err)
	}
	if turn.Status != protocol.TurnStatusFailed {
		t.Fatalf("turn status = %q, want failed", turn.Status)
	}
	if turn.Error == nil || !strings.Contains(turn.Error.Message, "410") {
		t.Fatalf("turn error = %+v, want 410 detail", turn.Error)
	}
	session, err := events[4].AsEventSessionSettled()
	if err != nil {
		t.Fatal(err)
	}
	if session.Reason != protocol.SettleReasonError {
		t.Fatalf("session reason = %q, want error", session.Reason)
	}
}

func TestPromptRejectionFailsCommand(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	process.turnID = "turn-1"
	process.requestID = "p1"
	feed(t, process,
		`{"id":"p1","type":"response","command":"prompt","success":false,"error":{"message":"no model"}}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"error", "command.completed"})
	errorEvent, err := events[0].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(errorEvent.Error.Message, "no model") {
		t.Fatalf("error message = %q, want no model", errorEvent.Error.Message)
	}
	completed, err := events[1].AsEventCommandCompleted()
	if err != nil {
		t.Fatal(err)
	}
	if completed.RequestId != "p1" || completed.Status != protocol.CommandCompletionStatusError {
		t.Fatalf("command.completed = %+v", completed)
	}
	if completed.Message == nil || !strings.Contains(*completed.Message, "no model") {
		t.Fatalf("command.completed message = %v", completed.Message)
	}
	if process.turnID != "" || process.requestID != "" {
		t.Fatalf("running state not cleared: turn %q request %q", process.turnID, process.requestID)
	}
}
