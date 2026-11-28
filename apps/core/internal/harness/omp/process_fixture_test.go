package omp

import (
	"context"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestFixtureTurnMappingAndAbort(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	ctx := context.Background()

	bootstrap := waitOutbound(t, outbound)
	if bootstrap["type"] != "get_state" {
		t.Fatalf("bootstrap frame = %v, want get_state", bootstrap)
	}
	ask := waitOutbound(t, outbound)
	if ask["type"] != "set_ask_dialog" || ask["enabled"] != true {
		t.Fatalf("bootstrap frame = %v, want set_ask_dialog enabled", ask)
	}
	if sub := waitOutbound(t, outbound); sub["type"] != "set_subagent_subscription" {
		t.Fatalf("bootstrap frame = %v, want set_subagent_subscription", sub)
	}
	if commands := waitOutbound(t, outbound); commands["type"] != "get_available_commands" {
		t.Fatalf("bootstrap frame = %v, want get_available_commands", commands)
	}

	if err := process.Send(ctx, commandPrompt("r-prompt-1", "s-test", "Think briefly")); err != nil {
		t.Fatalf("send prompt: %v", err)
	}
	if sent := waitOutbound(t, outbound); sent["type"] != "prompt" || sent["id"] != "r-prompt-1" {
		t.Fatalf("prompt frame = %v", sent)
	}

	cursor := 1
	cursor = feedUntil(t, input, lines, cursor, func(frame map[string]interface{}) bool {
		return frame["type"] == "extension_ui_request" && frame["id"] == "ui-2"
	})
	collected := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeUiRequested)
	})

	state := process.State()
	if state == nil || state.Model == nil || *state.Model != "example-provider/<model-id>" {
		t.Fatalf("state = %+v, want model example-provider/<model-id>", state)
	}
	if state.ThinkingLevel == nil || *state.ThinkingLevel != "low" {
		t.Fatalf("thinking level = %v, want low", state.ThinkingLevel)
	}
	if state.ContextUsage == nil || state.ContextUsage.Tokens != 6993 {
		t.Fatalf("context usage = %+v, want 6993 tokens", state.ContextUsage)
	}

	requested, err := collected[len(collected)-1].AsEventUiRequested()
	if err != nil {
		t.Fatalf("decode ui.requested: %v", err)
	}
	if requested.Request.Method != protocol.UiMethodSelect {
		t.Fatalf("UI method = %q, want select", requested.Request.Method)
	}
	if requested.Request.Kind == nil || *requested.Request.Kind != protocol.UiKindQuestion {
		t.Fatalf("UI kind = %v, want question", requested.Request.Kind)
	}
	if requested.Request.Options == nil || len(*requested.Request.Options) != 3 {
		t.Fatalf("UI options = %v, want 3", requested.Request.Options)
	}

	if err := process.Send(ctx, commandUIResponse("ui-response", "s-test", "ui-2", "Approve")); err != nil {
		t.Fatalf("send ui response: %v", err)
	}
	answer := waitOutbound(t, outbound)
	if answer["type"] != "extension_ui_response" || answer["id"] != "ui-2" || answer["value"] != "Approve" {
		t.Fatalf("UI response frame = %v", answer)
	}
	collected = append(collected, drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeUiResolved)
	})...)

	cursor = feedUntil(t, input, lines, cursor, func(frame map[string]interface{}) bool {
		return frame["type"] == "session_settled"
	})
	collected = append(collected, drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeSessionSettled)
	})...)
	assertFirstTurn(t, collected)

	// ---- Second prompt: abort while the tool is running ----
	if err := process.Send(ctx, commandPrompt("r-prompt-2", "s-test", "Run sleep 45")); err != nil {
		t.Fatalf("send second prompt: %v", err)
	}
	var sent map[string]interface{}
	for {
		sent = waitOutbound(t, outbound)
		if sent["type"] != "get_state" {
			break
		}
	}
	if sent["type"] != "prompt" || sent["id"] != "r-prompt-2" {
		t.Fatalf("second prompt frame = %v", sent)
	}
	cursor = feedUntil(t, input, lines, cursor, func(frame map[string]interface{}) bool {
		return frame["type"] == "tool_execution_start" && frame["toolCallId"] == "call-2"
	})
	second := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeToolStarted)
	})

	if err := process.Send(ctx, commandAbort("r-abort-1", "s-test")); err != nil {
		t.Fatalf("send abort: %v", err)
	}
	if sent := waitOutbound(t, outbound); sent["type"] != "abort" || sent["id"] != "r-abort-1" {
		t.Fatalf("abort frame = %v", sent)
	}
	cursor = feedUntil(t, input, lines, cursor, func(frame map[string]interface{}) bool {
		return frame["type"] == "session_settled"
	})
	second = append(second, drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeSessionSettled)
	})...)
	assertAbortTurn(t, second)
}

func assertFirstTurn(t *testing.T, events []protocol.Event) {
	t.Helper()
	filtered := make([]protocol.Event, 0, len(events))
	for _, event := range events {
		// Command catalog pushes and harness notices are session-level and
		// may arrive between a prompt acknowledgement and turn_start; they do
		// not belong to the turn mapping under test.
		switch eventType(t, event) {
		case string(protocol.EventTypeCommandsUpdated), string(protocol.EventTypeCommandOutput):
			continue
		}
		filtered = append(filtered, event)
	}
	events = filtered
	if len(events) == 0 || eventType(t, events[0]) != string(protocol.EventTypeTurnStarted) {
		t.Fatalf("first event = %v, want turn.started", events)
	}
	turnStarted, err := events[0].AsEventTurnStarted()
	if err != nil || turnStarted.RequestId == nil || *turnStarted.RequestId != "r-prompt-1" {
		t.Fatalf("turn.started = %+v, want requestId r-prompt-1", turnStarted)
	}
	allowed := map[string]bool{
		"turn.started": true, "message.delta": true, "message.completed": true,
		"tool.started": true, "tool.updated": true, "tool.completed": true,
		"ui.requested": true, "ui.resolved": true, "turn.settled": true, "session.settled": true,
		"command.output": true,
	}
	for _, event := range events {
		if !allowed[eventType(t, event)] {
			t.Fatalf("unexpected event type %q", eventType(t, event))
		}
	}
	if got := len(byType(t, events, "turn.started")); got != 1 {
		t.Fatalf("turn.started count = %d, want 1 (OMP has two turns per prompt)", got)
	}
	if got := len(byType(t, events, "ui.requested")); got != 1 {
		t.Fatalf("ui.requested count = %d, want 1 (setWidget must be filtered)", got)
	}
	resolved := byType(t, events, "ui.resolved")
	if len(resolved) != 1 {
		t.Fatalf("ui.resolved count = %d, want 1", len(resolved))
	}
	answer, err := resolved[0].AsEventUiResolved()
	if err != nil || answer.Resolution != protocol.UiResolutionAnswered {
		t.Fatalf("ui.resolved = %+v, want answered", answer)
	}
	if got := len(byType(t, events, "tool.updated")); got != 8 {
		t.Fatalf("tool.updated count = %d, want 8", got)
	}
	completedTools := byType(t, events, "tool.completed")
	if len(completedTools) != 1 {
		t.Fatalf("tool.completed count = %d, want 1", len(completedTools))
	}
	tool, err := completedTools[0].AsEventToolCompleted()
	if err != nil || tool.Tool.Status != protocol.ToolStatusCompleted || tool.Tool.Result == nil {
		t.Fatalf("tool.completed = %+v", tool.Tool)
	}

	deltas := byType(t, events, "message.delta")
	thinking, text := 0, 0
	deltaMessageIDs := map[string]bool{}
	for _, event := range deltas {
		delta, err := event.AsEventMessageDelta()
		if err != nil {
			t.Fatalf("decode delta: %v", err)
		}
		deltaMessageIDs[delta.MessageId] = true
		switch delta.Part {
		case protocol.MessageDeltaPartThinking:
			thinking++
		case protocol.MessageDeltaPartText:
			text++
		}
	}
	if thinking != 9 || text == 0 {
		t.Fatalf("delta counts thinking=%d text=%d", thinking, text)
	}

	completed := byType(t, events, "message.completed")
	if len(completed) != 4 {
		t.Fatalf("message.completed count = %d, want 4", len(completed))
	}
	var assistant *protocol.Message
search:
	for _, event := range completed {
		message, err := event.AsEventMessageCompleted()
		if err != nil {
			t.Fatalf("decode message: %v", err)
		}
		if message.Message.Role != protocol.MessageRoleAssistant || message.Message.Usage == nil {
			continue
		}
		for _, part := range message.Message.Parts {
			if part.Type == protocol.MessagePartTypeTool {
				// The fixture has more than one tool-use assistant message;
				// this turn's first one is the 13099-token message.
				value := message.Message
				assistant = &value
				break search
			}
		}
	}
	if assistant == nil {
		t.Fatal("no assistant message with usage")
	}
	if !deltaMessageIDs[assistant.Id] {
		t.Fatalf("assistant message id %q was never used by a delta", assistant.Id)
	}
	if assistant.Usage.TotalTokens == nil || *assistant.Usage.TotalTokens != 13099 {
		t.Fatalf("usage = %+v, want 13099 total tokens", assistant.Usage)
	}
	partTypes := map[protocol.MessagePartType]bool{}
	var toolPartID string
	for _, part := range assistant.Parts {
		partTypes[part.Type] = true
		if part.Type == protocol.MessagePartTypeTool && part.ToolCallId != nil {
			toolPartID = *part.ToolCallId
		}
	}
	if !partTypes[protocol.MessagePartTypeThinking] || !partTypes[protocol.MessagePartTypeText] || !partTypes[protocol.MessagePartTypeTool] {
		t.Fatalf("assistant part types = %v", partTypes)
	}
	if toolPartID != tool.Tool.Id {
		t.Fatalf("assistant tool part id = %q, tool card id = %q", toolPartID, tool.Tool.Id)
	}

	settled := byType(t, events, "turn.settled")
	if len(settled) != 1 {
		t.Fatalf("turn.settled count = %d, want 1", len(settled))
	}
	turn, err := settled[0].AsEventTurnSettled()
	if err != nil || turn.Status != protocol.TurnStatusCompleted {
		t.Fatalf("turn.settled = %+v, want completed", turn)
	}
	sessions := byType(t, events, "session.settled")
	if len(sessions) != 1 {
		t.Fatalf("session.settled count = %d, want 1", len(sessions))
	}
	if eventType(t, events[len(events)-1]) != "session.settled" {
		t.Fatalf("last event = %q, want session.settled", eventType(t, events[len(events)-1]))
	}
}

func assertAbortTurn(t *testing.T, events []protocol.Event) {
	t.Helper()
	var abortedTool *protocol.Tool
	for _, event := range byType(t, events, "tool.completed") {
		completed, err := event.AsEventToolCompleted()
		if err != nil {
			t.Fatalf("decode tool.completed: %v", err)
		}
		value := completed.Tool
		abortedTool = &value
	}
	if abortedTool == nil || abortedTool.Status != protocol.ToolStatusCancelled {
		t.Fatalf("aborted tool = %+v, want cancelled", abortedTool)
	}

	var cancelledRequest string
	for _, event := range byType(t, events, "ui.resolved") {
		resolved, err := event.AsEventUiResolved()
		if err != nil {
			t.Fatalf("decode ui.resolved: %v", err)
		}
		if resolved.Resolution == protocol.UiResolutionCancelled {
			cancelledRequest = resolved.RequestId
		}
	}
	if cancelledRequest != "ui-4" {
		t.Fatalf("ui.resolved cancelled request = %q, want ui-4", cancelledRequest)
	}

	settled := byType(t, events, "turn.settled")
	if len(settled) != 1 {
		t.Fatalf("turn.settled count = %d, want 1", len(settled))
	}
	turn, err := settled[0].AsEventTurnSettled()
	if err != nil || turn.Status != protocol.TurnStatusAborted {
		t.Fatalf("turn.settled = %+v, want aborted", turn)
	}
	sessions := byType(t, events, "session.settled")
	if len(sessions) != 1 {
		t.Fatalf("session.settled count = %d, want 1", len(sessions))
	}
	session, err := sessions[0].AsEventSessionSettled()
	if err != nil || session.Reason != protocol.SettleReasonAborted {
		t.Fatalf("session.settled = %+v, want aborted", session)
	}
}
