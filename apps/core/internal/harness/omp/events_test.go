package omp

import (
	"context"
	"io"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func feedLine(t *testing.T, writer io.Writer, raw string) {
	t.Helper()
	if _, err := writer.Write([]byte(raw + "\n")); err != nil {
		t.Fatalf("feed frame: %v", err)
	}
}

func drainCount(t *testing.T, events <-chan protocol.Event, want string, count int) []protocol.Event {
	t.Helper()
	collected := make([]protocol.Event, 0, count)
	for len(byType(t, collected, want)) < count {
		collected = append(collected, nextEvent(t, events))
	}
	return collected
}

func noEvent(t *testing.T, events <-chan protocol.Event, window time.Duration) {
	t.Helper()
	select {
	case event := <-events:
		t.Fatalf("unexpected event %q", eventType(t, event))
	case <-time.After(window):
	}
}

func TestCommandOutputCorrelatesWithActivePrompt(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	if err := process.Send(context.Background(), commandPrompt("r-local", "s-test", "/help")); err != nil {
		t.Fatalf("send prompt: %v", err)
	}
	if sent := waitFrameType(t, outbound, "prompt"); sent["id"] != "r-local" {
		t.Fatalf("prompt frame = %v", sent)
	}

	feedLine(t, input, `{"type":"command_output","text":"Available commands:"}`)
	feedLine(t, input, `{"type":"command_output","text":"  /help"}`)
	collected := drainCount(t, process.Events(), "command.output", 2)
	outputs := byType(t, collected, "command.output")
	for index, want := range []string{"Available commands:", "  /help"} {
		event, err := outputs[index].AsEventCommandOutput()
		if err != nil {
			t.Fatalf("decode command.output: %v", err)
		}
		if event.Text != want || event.RequestId == nil || *event.RequestId != "r-local" {
			t.Fatalf("command.output = %+v, want text %q from r-local", event, want)
		}
		if event.SessionId != "s-test" {
			t.Fatalf("command.output session = %q", event.SessionId)
		}
	}

	// Completing the local command clears the correlation for later frames.
	feedLine(t, input, `{"id":"r-local","type":"response","command":"prompt","success":true,"data":{"agentInvoked":false}}`)
	completed := drainCount(t, process.Events(), "command.completed", 1)
	if _, err := completed[len(completed)-1].AsEventCommandCompleted(); err != nil {
		t.Fatalf("decode command.completed: %v", err)
	}

	feedLine(t, input, `{"type":"command_output","text":"late"}`)
	event, err := nextEvent(t, process.Events()).AsEventCommandOutput()
	if err != nil {
		t.Fatalf("decode late command.output: %v", err)
	}
	if event.RequestId != nil || event.Text != "late" {
		t.Fatalf("late command.output = %+v, want no request id", event)
	}
}

func TestLocalPromptResponseCompletesCommand(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	ctx := context.Background()

	if err := process.Send(ctx, commandPrompt("p-local", "s-test", "/help")); err != nil {
		t.Fatalf("send prompt: %v", err)
	}
	_ = waitFrameType(t, outbound, "prompt")

	response := `{"id":"p-local","type":"response","command":"prompt","success":true,"data":{"agentInvoked":false}}`
	feedLine(t, input, response)
	collected := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == "command.completed"
	})
	completed, err := collected[len(collected)-1].AsEventCommandCompleted()
	if err != nil {
		t.Fatalf("decode command.completed: %v", err)
	}
	if completed.RequestId != "p-local" || completed.Status != protocol.CommandCompletionStatusCompleted || completed.SessionId != "s-test" {
		t.Fatalf("command.completed = %+v", completed)
	}
	if turns := byType(t, collected, "turn.started"); len(turns) != 0 {
		t.Fatalf("local command emitted turn.started: %+v", turns)
	}

	process.mu.Lock()
	promptID, turnID := process.promptID, process.turnID
	process.mu.Unlock()
	if promptID != "" || turnID != "" {
		t.Fatalf("prompt state left hanging: promptID=%q turnID=%q", promptID, turnID)
	}

	// OMP may also send prompt_result for the same local command; both paths
	// must dedupe by request id and must not emit turn.settled.
	feedLine(t, input, `{"type":"prompt_result","id":"p-local","agentInvoked":false,"status":"completed","sessionSettled":true}`)
	feedLine(t, input, response)
	noEvent(t, process.Events(), 200*time.Millisecond)
}

func TestLocalPromptResultCompletesCommand(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	ctx := context.Background()

	if err := process.Send(ctx, commandPrompt("p-local-result", "s-test", "/status")); err != nil {
		t.Fatalf("send prompt: %v", err)
	}
	_ = waitFrameType(t, outbound, "prompt")

	result := `{"type":"prompt_result","id":"p-local-result","agentInvoked":false,"status":"completed","sessionSettled":true}`
	feedLine(t, input, result)
	collected := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == "command.completed"
	})
	completed, err := collected[len(collected)-1].AsEventCommandCompleted()
	if err != nil {
		t.Fatalf("decode command.completed: %v", err)
	}
	if completed.RequestId != "p-local-result" || completed.Status != protocol.CommandCompletionStatusCompleted {
		t.Fatalf("command.completed = %+v", completed)
	}
	if turns := byType(t, collected, "turn.settled"); len(turns) != 0 {
		t.Fatalf("local prompt_result emitted turn.settled: %+v", turns)
	}

	// Replaying the same prompt_result must not repeat the completion.
	feedLine(t, input, result)
	feedLine(t, input, result)
	noEvent(t, process.Events(), 200*time.Millisecond)
}

func TestRejectedPromptCompletesWithError(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	if err := process.Send(context.Background(), commandPrompt("p-rejected", "s-test", "hello")); err != nil {
		t.Fatalf("send prompt: %v", err)
	}
	_ = waitFrameType(t, outbound, "prompt")

	rejected := `{"id":"p-rejected","type":"response","command":"prompt","success":false,"error":"provider rejected the prompt"}`
	feedLine(t, input, rejected)
	collected := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == "command.completed"
	})
	completed, err := collected[len(collected)-1].AsEventCommandCompleted()
	if err != nil {
		t.Fatalf("decode command.completed: %v", err)
	}
	if completed.RequestId != "p-rejected" || completed.Status != protocol.CommandCompletionStatusError {
		t.Fatalf("command.completed = %+v", completed)
	}
	if completed.Message == nil || *completed.Message != "provider rejected the prompt" {
		t.Fatalf("message = %v", completed.Message)
	}
	if got := len(byType(t, collected, "error")); got != 0 {
		t.Fatalf("rejected prompt emitted %d error events", got)
	}
	if got := len(byType(t, collected, "turn.settled")); got != 0 {
		t.Fatalf("rejected prompt emitted %d turn.settled events", got)
	}

	process.mu.Lock()
	promptID, turnID := process.promptID, process.turnID
	process.mu.Unlock()
	if promptID != "" || turnID != "" {
		t.Fatalf("prompt state left hanging: promptID=%q turnID=%q", promptID, turnID)
	}

	feedLine(t, input, rejected)
	noEvent(t, process.Events(), 150*time.Millisecond)
}

func TestLocalPromptResultAbortedCompletesCancelled(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	if err := process.Send(context.Background(), commandPrompt("p-aborted", "s-test", "/model")); err != nil {
		t.Fatalf("send prompt: %v", err)
	}
	_ = waitFrameType(t, outbound, "prompt")

	feedLine(t, input, `{"type":"prompt_result","id":"p-aborted","agentInvoked":false,"status":"aborted","sessionSettled":true}`)
	collected := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == "command.completed"
	})
	completed, err := collected[len(collected)-1].AsEventCommandCompleted()
	if err != nil {
		t.Fatalf("decode command.completed: %v", err)
	}
	if completed.RequestId != "p-aborted" || completed.Status != protocol.CommandCompletionStatusCancelled {
		t.Fatalf("command.completed = %+v", completed)
	}
	if got := len(byType(t, collected, "turn.settled")); got != 0 {
		t.Fatalf("aborted local prompt emitted %d turn.settled events", got)
	}
}

func TestSessionMetadataFramesUpdateState(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, _ := newTestProcess(t, lines[0].Frame)

	feedLine(t, input, `{"type":"session_info_update","title":"Sidebar layout","sessionId":"native-1"}`)
	event := nextEvent(t, process.Events())
	updated, err := event.AsEventSessionUpdated()
	if err != nil {
		t.Fatalf("decode session.updated: %v", err)
	}
	if updated.Title == nil || *updated.Title != "Sidebar layout" || updated.SessionId != "s-test" {
		t.Fatalf("session.updated = %+v", updated)
	}

	// An empty title is not a rename.
	feedLine(t, input, `{"type":"session_info_update","title":"","sessionId":"native-1"}`)
	noEvent(t, process.Events(), 150*time.Millisecond)

	feedLine(t, input, `{"type":"config_update","model":{"provider":"commandcode","id":"deepseek/deepseek-v4.1-flash"},"thinkingLevel":"high"}`)
	event = nextEvent(t, process.Events())
	updated, err = event.AsEventSessionUpdated()
	if err != nil {
		t.Fatalf("decode config session.updated: %v", err)
	}
	if updated.Model == nil || *updated.Model != "commandcode/deepseek/deepseek-v4.1-flash" {
		t.Fatalf("model = %v", updated.Model)
	}
	if updated.ThinkingLevel == nil || *updated.ThinkingLevel != "high" {
		t.Fatalf("thinking = %v", updated.ThinkingLevel)
	}

	state := process.State()
	if state == nil || state.Model == nil || *state.Model != "commandcode/deepseek/deepseek-v4.1-flash" {
		t.Fatalf("state model = %+v", state)
	}
	if state.ThinkingLevel == nil || *state.ThinkingLevel != "high" {
		t.Fatalf("state thinking = %+v", state)
	}

	// A later get_state snapshot must normalize the same model string.
	feedLine(t, input, `{"id":"r-state","type":"response","command":"get_state","success":true,"data":{"model":{"id":"deepseek/deepseek-v4.1-flash","provider":"commandcode"},"thinkingLevel":"high"}}`)
	waitFor(t, func() bool {
		state := process.State()
		return state != nil && state.Model != nil && *state.Model == "commandcode/deepseek/deepseek-v4.1-flash"
	})
}

func TestCapabilitiesAdvertiseCommandOutput(t *testing.T) {
	capabilities := New(Config{}).Capabilities()
	if !capabilities.CommandOutput || !capabilities.Commands {
		t.Fatalf("capabilities = %+v, want commands and command output", capabilities)
	}
}

func TestAgentEndTerminalSettlesTurnAndSession(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	if err := process.Send(context.Background(), commandPrompt("p-terminal", "s-test", "final")); err != nil {
		t.Fatalf("send prompt: %v", err)
	}
	_ = waitFrameType(t, outbound, "prompt")

	feedLine(t, input, `{"type":"turn_end","message":{"role":"assistant","content":[],"stopReason":"stop","timestamp":1},"toolResults":[]}`)
	feedLine(t, input, `{"type":"agent_end","messages":[],"isTerminal":false}`)
	noEvent(t, process.Events(), 100*time.Millisecond)

	feedLine(t, input, `{"type":"agent_end","messages":[],"isTerminal":true}`)
	feedLine(t, input, `{"type":"prompt_result","id":"p-terminal","agentInvoked":true,"status":"completed","sessionSettled":true}`)
	collected := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == "session.settled"
	})
	turns := byType(t, collected, "turn.settled")
	if len(turns) != 1 {
		t.Fatalf("turn.settled count = %d, events = %v", len(turns), collected)
	}
	settled, err := turns[0].AsEventTurnSettled()
	if err != nil {
		t.Fatal(err)
	}
	if settled.TurnId != "turn-"+process.runID+"-1" || settled.Status != protocol.TurnStatusCompleted {
		t.Fatalf("turn.settled = %+v", settled)
	}
	if sessions := byType(t, collected, "session.settled"); len(sessions) != 1 {
		t.Fatalf("session.settled count = %d", len(sessions))
	}

	// Older OMP frames must not duplicate the terminal signals.
	feedLine(t, input, `{"type":"prompt_result","id":"p-terminal","agentInvoked":true,"status":"completed","sessionSettled":true}`)
	feedLine(t, input, `{"type":"session_settled"}`)
	noEvent(t, process.Events(), 150*time.Millisecond)
}
