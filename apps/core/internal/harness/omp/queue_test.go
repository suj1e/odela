package omp

import (
	"context"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestSendPromptStreamingBehaviorQueuesWithoutStartingTurn(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, _, outbound := newTestProcess(t, lines[0].Frame)
	ctx := context.Background()

	behaviors := []protocol.CommandPromptStreamingBehavior{
		protocol.PromptStreamingBehaviorSteer,
		protocol.PromptStreamingBehaviorFollowUp,
	}
	for _, behavior := range behaviors {
		id := "r-" + string(behavior)
		if err := process.Send(ctx, commandPromptWithBehavior(id, "s-test", "Queued text", behavior)); err != nil {
			t.Fatalf("send %s prompt: %v", behavior, err)
		}
		frame := waitFrameType(t, outbound, "prompt")
		if frame["id"] != id || frame["message"] != "Queued text" {
			t.Fatalf("prompt frame = %v", frame)
		}
		if frame["streamingBehavior"] != string(behavior) {
			t.Fatalf("streamingBehavior = %v, want %q", frame["streamingBehavior"], behavior)
		}

		process.mu.Lock()
		turnID, promptID, turnCount := process.turnID, process.promptID, process.turnCount
		process.mu.Unlock()
		if turnID != "" || promptID != "" || turnCount != 0 {
			t.Fatalf("%s prompt started a turn: turnID=%q promptID=%q count=%d", behavior, turnID, promptID, turnCount)
		}
	}
}

func TestSendPromptWithoutBehaviorStillStartsTurn(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, _, outbound := newTestProcess(t, lines[0].Frame)

	if err := process.Send(context.Background(), commandPrompt("r-normal", "s-test", "Hello")); err != nil {
		t.Fatalf("send prompt: %v", err)
	}
	frame := waitFrameType(t, outbound, "prompt")
	if _, ok := frame["streamingBehavior"]; ok {
		t.Fatalf("normal prompt carried streamingBehavior: %v", frame)
	}
	process.mu.Lock()
	turnID, promptID, turnCount := process.turnID, process.promptID, process.turnCount
	process.mu.Unlock()
	if turnID == "" || promptID != "r-normal" || turnCount != 1 {
		t.Fatalf("normal prompt state: turnID=%q promptID=%q count=%d", turnID, promptID, turnCount)
	}
}

func TestSendQueueRemoveAndPromote(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, _, outbound := newTestProcess(t, lines[0].Frame)
	ctx := context.Background()

	if err := process.Send(ctx, commandQueueRemove("q-remove", "Use the existing parser", protocol.QueueNameSteering)); err != nil {
		t.Fatalf("send queue.remove: %v", err)
	}
	frame := waitFrameType(t, outbound, "remove_queued_message")
	if frame["id"] != "q-remove" || frame["message"] != "Use the existing parser" || frame["queue"] != "steering" {
		t.Fatalf("remove frame = %v", frame)
	}

	if err := process.Send(ctx, commandQueuePromote("q-promote", "Also update the tests")); err != nil {
		t.Fatalf("send queue.promote: %v", err)
	}
	frame = waitFrameType(t, outbound, "promote_queued_message")
	if frame["id"] != "q-promote" || frame["message"] != "Also update the tests" {
		t.Fatalf("promote frame = %v", frame)
	}
	if _, ok := frame["queue"]; ok {
		t.Fatalf("promote frame carried queue: %v", frame)
	}
}

func TestQueueUpdateEmitsWorkspaceEvent(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, _ := newTestProcess(t, lines[0].Frame)

	feedLine(t, input, `{"type":"queue_update","steering":["Use the existing parser"],"followUp":["Also update the tests","And the docs"],"liveSteered":1}`)

	event := nextEvent(t, process.Events())
	if eventType(t, event) != string(protocol.EventTypeQueueUpdated) {
		t.Fatalf("event = %q, want queue.updated", eventType(t, event))
	}
	updated, err := event.AsEventQueueUpdated()
	if err != nil {
		t.Fatalf("decode queue.updated: %v", err)
	}
	if len(updated.Steering) != 1 || updated.Steering[0] != "Use the existing parser" {
		t.Fatalf("steering = %v", updated.Steering)
	}
	if len(updated.FollowUp) != 2 || updated.FollowUp[0] != "Also update the tests" || updated.FollowUp[1] != "And the docs" {
		t.Fatalf("followUp = %v", updated.FollowUp)
	}

	state := process.State()
	if state == nil || state.QueuedMessages == nil {
		t.Fatalf("state = %+v, want queued messages", state)
	}
	queued := *state.QueuedMessages
	if steering, _ := queued["steering"].([]string); len(steering) != 1 || steering[0] != "Use the existing parser" {
		t.Fatalf("state steering = %v", queued["steering"])
	}
	followUp, _ := queued["followUp"].([]string)
	if len(followUp) != 2 || followUp[1] != "And the docs" {
		t.Fatalf("state followUp = %v", queued["followUp"])
	}
}

func TestQueueUpdateWithEmptyQueuesEmitsArrays(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, _ := newTestProcess(t, lines[0].Frame)

	feedLine(t, input, `{"type":"queue_update","steering":[],"followUp":[],"liveSteered":0}`)

	event := nextEvent(t, process.Events())
	updated, err := event.AsEventQueueUpdated()
	if err != nil {
		t.Fatalf("decode queue.updated: %v", err)
	}
	if updated.Steering == nil || updated.FollowUp == nil {
		t.Fatalf("empty queues = %#v/%#v, want non-nil arrays", updated.Steering, updated.FollowUp)
	}
}

func TestQueueResponseFailuresEmitWorkspaceError(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, _ := newTestProcess(t, lines[0].Frame)

	cases := []struct {
		name   string
		frame  string
		expect string
	}{
		{
			name:   "remove rejected",
			frame:  `{"type":"response","id":"q-1","command":"remove_queued_message","success":false,"error":"message must be a string"}`,
			expect: "remove_queued_message",
		},
		{
			name:   "promote rejected",
			frame:  `{"type":"response","id":"q-2","command":"promote_queued_message","success":false,"error":{"message":"boom"}}`,
			expect: "promote_queued_message",
		},
	}
	for _, testCase := range cases {
		feedLine(t, input, testCase.frame)
		event := nextEvent(t, process.Events())
		if eventType(t, event) != string(protocol.EventTypeError) {
			t.Fatalf("%s event = %q, want error", testCase.name, eventType(t, event))
		}
		failure, err := event.AsEventError()
		if err != nil {
			t.Fatalf("%s decode error: %v", testCase.name, err)
		}
		if !strings.Contains(failure.Error.Message, testCase.expect) {
			t.Fatalf("%s message = %q, want %q", testCase.name, failure.Error.Message, testCase.expect)
		}
	}
}

func TestUnmatchedQueueResponsesEmitNotFound(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, _ := newTestProcess(t, lines[0].Frame)

	feedLine(t, input, `{"type":"response","id":"q-1","command":"remove_queued_message","success":true,"data":{"removed":false}}`)
	event := nextEvent(t, process.Events())
	failure, err := event.AsEventError()
	if err != nil {
		t.Fatalf("decode remove not-found: %v", err)
	}
	if failure.Error.Code != protocol.ErrorCodeNotFound {
		t.Fatalf("remove error code = %q, want not_found", failure.Error.Code)
	}

	feedLine(t, input, `{"type":"response","id":"q-2","command":"promote_queued_message","success":true,"data":{"promoted":false}}`)
	event = nextEvent(t, process.Events())
	failure, err = event.AsEventError()
	if err != nil {
		t.Fatalf("decode promote not-found: %v", err)
	}
	if failure.Error.Code != protocol.ErrorCodeNotFound {
		t.Fatalf("promote error code = %q, want not_found", failure.Error.Code)
	}
}

func commandPromptWithBehavior(id, sessionID, text string, behavior protocol.CommandPromptStreamingBehavior) protocol.Command {
	value := protocol.CommandPrompt{
		Id:                id,
		ProtocolVersion:   protocol.V1,
		SessionId:         sessionID,
		StreamingBehavior: &behavior,
		Text:              text,
		Type:              protocol.CommandTypePrompt,
	}
	var command protocol.Command
	if err := command.FromCommandPrompt(value); err != nil {
		panic(err)
	}
	return command
}

func commandQueueRemove(id, message string, queue protocol.CommandQueueRemoveQueue) protocol.Command {
	value := protocol.CommandQueueRemove{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       "s-test",
		Message:         message,
		Queue:           queue,
		Type:            protocol.CommandTypeQueueRemove,
	}
	var command protocol.Command
	if err := command.FromCommandQueueRemove(value); err != nil {
		panic(err)
	}
	return command
}

func commandQueuePromote(id, message string) protocol.Command {
	value := protocol.CommandQueuePromote{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       "s-test",
		Message:         message,
		Type:            protocol.CommandTypeQueuePromote,
	}
	var command protocol.Command
	if err := command.FromCommandQueuePromote(value); err != nil {
		panic(err)
	}
	return command
}
