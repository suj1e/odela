package pi

import (
	"context"
	"errors"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestSendPromptStreamingBehaviorLeavesActiveTurnAlone(t *testing.T) {
	process, collector := newWritableProcess(t)
	process.mu.Lock()
	process.turnActive = true
	process.turnID = "turn-active"
	process.requestID = "prompt-original"
	process.aborting = true
	process.lastStop = "toolUse"
	process.lastError = "previous error"
	process.assistantID = "assistant-live"
	process.mu.Unlock()

	behaviors := []protocol.CommandPromptStreamingBehavior{
		protocol.PromptStreamingBehaviorSteer,
		protocol.PromptStreamingBehaviorFollowUp,
	}
	for _, behavior := range behaviors {
		id := "q-" + string(behavior)
		raw := `{"id":"` + id + `","type":"prompt","protocolVersion":"1","sessionId":"session-test","text":"queued text","streamingBehavior":"` + string(behavior) + `"}`
		if err := process.Send(context.Background(), command(t, raw)); err != nil {
			t.Fatalf("send %s prompt: %v", behavior, err)
		}
	}

	frames := collector.frames(t)
	if len(frames) != len(behaviors) {
		t.Fatalf("frames = %d, want %d: %v", len(frames), len(behaviors), frames)
	}
	for index, behavior := range behaviors {
		frame := frames[index]
		if frame["type"] != "prompt" || frame["message"] != "queued text" {
			t.Fatalf("%s frame = %v", behavior, frame)
		}
		if frame["streamingBehavior"] != string(behavior) {
			t.Fatalf("%s streamingBehavior = %v", behavior, frame["streamingBehavior"])
		}
	}

	process.mu.Lock()
	defer process.mu.Unlock()
	if !process.turnActive || process.turnID != "turn-active" || process.requestID != "prompt-original" {
		t.Fatalf("active turn changed: active=%v turn=%q request=%q", process.turnActive, process.turnID, process.requestID)
	}
	if process.pendingPromptID != "" {
		t.Fatalf("queued prompt replaced correlation: pendingPromptID=%q", process.pendingPromptID)
	}
	if !process.aborting || process.lastStop != "toolUse" || process.lastError != "previous error" || process.assistantID != "assistant-live" {
		t.Fatalf("active turn fields reset: %+v", process)
	}
}

func TestSendPromptWithoutBehaviorResetsTurnState(t *testing.T) {
	process, collector := newWritableProcess(t)
	process.mu.Lock()
	process.turnActive = true
	process.turnID = "turn-active"
	process.aborting = true
	process.lastStop = "toolUse"
	process.lastError = "previous error"
	process.assistantID = "assistant-live"
	process.mu.Unlock()

	raw := `{"id":"p-normal","type":"prompt","protocolVersion":"1","sessionId":"session-test","text":"hello"}`
	if err := process.Send(context.Background(), command(t, raw)); err != nil {
		t.Fatalf("send prompt: %v", err)
	}

	frames := collector.frames(t)
	if len(frames) != 1 {
		t.Fatalf("frames = %v", frames)
	}
	if _, ok := frames[0]["streamingBehavior"]; ok {
		t.Fatalf("normal prompt carried streamingBehavior: %v", frames[0])
	}

	process.mu.Lock()
	defer process.mu.Unlock()
	if process.pendingPromptID != "p-normal" {
		t.Fatalf("pendingPromptID = %q, want p-normal", process.pendingPromptID)
	}
	if process.aborting || process.lastStop != "" || process.lastError != "" || process.assistantID != "" {
		t.Fatalf("normal prompt left stale state: %+v", process)
	}
	if !process.turnActive || process.turnID != "turn-active" {
		t.Fatalf("normal prompt changed active turn: active=%v turn=%q", process.turnActive, process.turnID)
	}
}

func TestSendQueueClear(t *testing.T) {
	process, collector := newWritableProcess(t)
	raw := `{"id":"q-clear","type":"queue.clear","protocolVersion":"1","sessionId":"session-test"}`
	if err := process.Send(context.Background(), command(t, raw)); err != nil {
		t.Fatalf("send queue.clear: %v", err)
	}
	frames := collector.frames(t)
	if len(frames) != 1 {
		t.Fatalf("frames = %v", frames)
	}
	if frames[0]["type"] != "clear_queue" || frames[0]["id"] != "q-clear" {
		t.Fatalf("clear frame = %v", frames[0])
	}
}

func TestQueueUpdateEmitsEventAndUpdatesState(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process, `{"type":"queue_update","steering":["Focus on errors"],"followUp":["Then summarize","And test"]}`)

	events := drain(process)
	if len(events) != 1 {
		t.Fatalf("events = %v", events)
	}
	updated, err := events[0].AsEventQueueUpdated()
	if err != nil {
		t.Fatalf("decode queue.updated: %v", err)
	}
	if len(updated.Steering) != 1 || updated.Steering[0] != "Focus on errors" {
		t.Fatalf("steering = %v", updated.Steering)
	}
	if len(updated.FollowUp) != 2 || updated.FollowUp[0] != "Then summarize" || updated.FollowUp[1] != "And test" {
		t.Fatalf("followUp = %v", updated.FollowUp)
	}

	state := process.State()
	if state == nil || state.QueuedMessages == nil {
		t.Fatalf("state = %+v, want queued messages", state)
	}
	queued := *state.QueuedMessages
	steering, _ := queued["steering"].([]string)
	if len(steering) != 1 || steering[0] != "Focus on errors" {
		t.Fatalf("state steering = %v", queued["steering"])
	}
	followUp, _ := queued["followUp"].([]string)
	if len(followUp) != 2 || followUp[1] != "And test" {
		t.Fatalf("state followUp = %v", queued["followUp"])
	}
}

func TestQueueClearResponseClearsStateOnce(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process, `{"type":"queue_update","steering":["Focus on errors"],"followUp":["Summarize"]}`)
	drain(process)

	feed(t, process, `{"id":"q-clear","type":"response","command":"clear_queue","success":true,"data":{"steering":["Focus on errors"],"followUp":["Summarize"]}}`)
	events := drain(process)
	if len(events) != 1 {
		t.Fatalf("events = %v, want one queue.updated", events)
	}
	updated, err := events[0].AsEventQueueUpdated()
	if err != nil {
		t.Fatalf("decode queue.updated: %v", err)
	}
	if len(updated.Steering) != 0 || len(updated.FollowUp) != 0 {
		t.Fatalf("cleared queues = %v/%v", updated.Steering, updated.FollowUp)
	}
	if state := process.State(); state == nil || state.QueuedMessages == nil {
		t.Fatalf("state = %+v, want empty queue snapshot", state)
	} else {
		queued := *state.QueuedMessages
		if steering, _ := queued["steering"].([]string); len(steering) != 0 {
			t.Fatalf("state steering = %v", queued["steering"])
		}
	}

	// Pi emits queue_update after clearing; the duplicate must not re-emit.
	feed(t, process, `{"type":"queue_update","steering":[],"followUp":[]}`)
	if events := drain(process); len(events) != 0 {
		t.Fatalf("duplicate queue.updated = %v", events)
	}
}

func TestQueueClearResponseFailureEmitsError(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process, `{"id":"q-clear","type":"response","command":"clear_queue","success":false,"error":{"message":"queue is locked"}}`)
	events := drain(process)
	if len(events) != 1 {
		t.Fatalf("events = %v", events)
	}
	failure, err := events[0].AsEventError()
	if err != nil {
		t.Fatalf("decode error: %v", err)
	}
	if failure.Error.Message == "" {
		t.Fatal("empty error message")
	}
}

func TestQueueRemoveAndPromoteUnsupported(t *testing.T) {
	process, collector := newWritableProcess(t)
	cases := []string{
		`{"id":"q-remove","type":"queue.remove","protocolVersion":"1","sessionId":"session-test","message":"Focus on errors","queue":"steering"}`,
		`{"id":"q-promote","type":"queue.promote","protocolVersion":"1","sessionId":"session-test","message":"Summarize"}`,
	}
	for _, raw := range cases {
		err := process.Send(context.Background(), command(t, raw))
		if !errors.Is(err, ErrUnsupportedCommand) {
			t.Fatalf("send %s error = %v, want ErrUnsupportedCommand", raw, err)
		}
	}
	if frames := collector.frames(t); len(frames) != 0 {
		t.Fatalf("unsupported commands wrote frames: %v", frames)
	}
}

func TestCapabilitiesReportQueueSubset(t *testing.T) {
	if !New(Config{}).Capabilities().Queue {
		t.Fatal("queue capability must be true for clear and steering support")
	}
}
