package pi

import (
	"context"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestHandledPromptCompletesCommand(t *testing.T) {
	process, collector := newWritableProcess(t)
	prompt := command(t, `{"id":"p1","type":"prompt","protocolVersion":"1","sessionId":"session-test","text":"/model"}`)
	if err := process.Send(context.Background(), prompt); err != nil {
		t.Fatalf("prompt: %v", err)
	}
	feed(t, process,
		`{"id":"p1","type":"response","command":"prompt","success":true,"data":{"disposition":"handled"}}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"command.completed"})
	completed, err := events[0].AsEventCommandCompleted()
	if err != nil {
		t.Fatal(err)
	}
	if completed.RequestId != "p1" || completed.Status != protocol.CommandCompletionStatusCompleted {
		t.Fatalf("command.completed = %+v", completed)
	}
	if process.turnActive || process.turnID != "" || process.requestID != "" {
		t.Fatalf("handled prompt left turn state: active=%v turn=%q request=%q", process.turnActive, process.turnID, process.requestID)
	}
	if frames := collector.frames(t); len(frames) != 1 || frames[0]["type"] != "prompt" {
		t.Fatalf("frames = %v", frames)
	}
}

func TestStartedPromptWaitsForTurnStart(t *testing.T) {
	process, _ := newWritableProcess(t)
	prompt := command(t, `{"id":"p1","type":"prompt","protocolVersion":"1","sessionId":"session-test","text":"hello"}`)
	if err := process.Send(context.Background(), prompt); err != nil {
		t.Fatalf("prompt: %v", err)
	}
	feed(t, process,
		`{"id":"p1","type":"response","command":"prompt","success":true,"data":{"disposition":"started"}}`,
	)
	if events := drain(process); len(events) != 0 {
		t.Fatalf("started disposition emitted %v", events)
	}
	feed(t, process, `{"type":"turn_start"}`)
	events := drain(process)
	assertEventTypes(t, events, []string{"turn.started"})
	started, err := events[0].AsEventTurnStarted()
	if err != nil {
		t.Fatal(err)
	}
	if started.RequestId == nil || *started.RequestId != "p1" {
		t.Fatalf("turn requestId = %v", started.RequestId)
	}
}

func TestQueuedPromptDoesNotCreateTurn(t *testing.T) {
	process, _ := newWritableProcess(t)
	prompt := command(t, `{"id":"p1","type":"prompt","protocolVersion":"1","sessionId":"session-test","text":"hello"}`)
	if err := process.Send(context.Background(), prompt); err != nil {
		t.Fatalf("prompt: %v", err)
	}
	feed(t, process,
		`{"id":"p1","type":"response","command":"prompt","success":true,"data":{"disposition":"queued"}}`,
	)
	if events := drain(process); len(events) != 0 {
		t.Fatalf("queued disposition emitted %v", events)
	}
	if process.turnActive || process.turnID != "" {
		t.Fatalf("queued prompt started a turn: active=%v turn=%q", process.turnActive, process.turnID)
	}
}

func TestHandledPromptDuringActiveTurnKeepsTurn(t *testing.T) {
	process, _ := newWritableProcess(t)
	process.turnActive = true
	process.turnID = "turn-live"
	process.requestID = "p0"
	process.pendingPromptID = "p1"
	feed(t, process,
		`{"id":"p1","type":"response","command":"prompt","success":true,"data":{"disposition":"handled"}}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"command.completed"})
	if !process.turnActive || process.turnID != "turn-live" || process.requestID != "p0" {
		t.Fatalf("active turn clobbered: active=%v turn=%q request=%q", process.turnActive, process.turnID, process.requestID)
	}
	if process.pendingPromptID != "" {
		t.Fatalf("pending prompt id = %q", process.pendingPromptID)
	}
}

func TestPromptRejectedDuringActiveTurnKeepsTurn(t *testing.T) {
	process, _ := newWritableProcess(t)
	process.turnActive = true
	process.turnID = "turn-live"
	process.requestID = "p0"
	process.pendingPromptID = "p1"
	feed(t, process,
		`{"id":"p1","type":"response","command":"prompt","success":false,"error":"already streaming"}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"error", "command.completed"})
	completed, err := events[1].AsEventCommandCompleted()
	if err != nil {
		t.Fatal(err)
	}
	if completed.Status != protocol.CommandCompletionStatusError {
		t.Fatalf("status = %q", completed.Status)
	}
	if !process.turnActive || process.turnID != "turn-live" {
		t.Fatalf("active turn clobbered: active=%v turn=%q", process.turnActive, process.turnID)
	}
}
