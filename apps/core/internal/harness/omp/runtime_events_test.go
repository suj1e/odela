package omp

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func commandSessionControl(id, sessionID string, op protocol.CommandSessionControlOp) protocol.Command {
	value := protocol.CommandSessionControl{
		Id:              id,
		Op:              op,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeSessionControl,
	}
	var command protocol.Command
	if err := command.FromCommandSessionControl(value); err != nil {
		panic(err)
	}
	return command
}

func TestAutoCompactionStartAndEnd(t *testing.T) {
	process, input, outbound := newCompactTestProcess(t)

	feedLine(t, input, `{"type":"auto_compaction_start","reason":"threshold","action":"remote"}`)
	startEvents := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == "compaction.updated"
	})
	if len(startEvents) != 1 {
		t.Fatalf("compaction start events = %v", startEvents)
	}
	started, err := startEvents[0].AsEventCompaction()
	if err != nil {
		t.Fatal(err)
	}
	if started.Phase != protocol.Started || started.Compaction.Reason == nil || *started.Compaction.Reason != "threshold" {
		t.Fatalf("compaction start = %+v", started)
	}
	waitFor(t, func() bool {
		state := process.State()
		return state != nil && state.IsCompacting != nil && *state.IsCompacting
	})

	feedLine(t, input, `{"type":"auto_compaction_end","action":"remote","result":{"summary":"condensed"},"aborted":false,"willRetry":false}`)
	endEvents := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == "compaction.updated"
	})
	if len(endEvents) != 1 {
		t.Fatalf("compaction end events = %v", endEvents)
	}
	ended, err := endEvents[0].AsEventCompaction()
	if err != nil {
		t.Fatal(err)
	}
	if ended.Phase != protocol.Ended || ended.Compaction.Summary == nil || *ended.Compaction.Summary != "condensed" {
		t.Fatalf("compaction end = %+v", ended)
	}
	if sent := waitFrameType(t, outbound, "get_state"); sent == nil {
		t.Fatal("committed compaction did not refresh state")
	}
	waitFor(t, func() bool {
		state := process.State()
		return state != nil && state.IsCompacting != nil && !*state.IsCompacting
	})
}

func TestAutoCompactionFailureSurfacesError(t *testing.T) {
	process, input, outbound := newCompactTestProcess(t)

	feedLine(t, input, `{"type":"auto_compaction_start","reason":"overflow","action":"snapcompact"}`)
	feedLine(t, input, `{"type":"auto_compaction_end","action":"snapcompact","aborted":false,"willRetry":true,"errorMessage":"compaction provider failed"}`)

	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == "error"
	})
	if len(events) != 3 || eventType(t, events[0]) != "compaction.updated" || eventType(t, events[1]) != "compaction.updated" {
		t.Fatalf("compaction failure events = %v", events)
	}
	failure, err := events[len(events)-1].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"snapcompact", "compaction provider failed"} {
		if !strings.Contains(failure.Error.Message, want) {
			t.Fatalf("error %q missing %q", failure.Error.Message, want)
		}
	}
	if failure.Error.Retryable {
		t.Fatal("compaction failure must not be retryable")
	}
	_ = waitFrameType(t, outbound, "get_state")
}

func TestSkippedCompactionIsNotAnError(t *testing.T) {
	process, input, outbound := newCompactTestProcess(t)

	feedLine(t, input, `{"type":"auto_compaction_end","action":"context-full","aborted":false,"willRetry":false,"skipped":true,"errorMessage":"nothing to compact"}`)
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == "compaction.updated"
	})
	if len(events) != 1 {
		t.Fatalf("skipped compaction events = %v", events)
	}
	ended, err := events[0].AsEventCompaction()
	if err != nil {
		t.Fatal(err)
	}
	if ended.Compaction.Skipped == nil || !*ended.Compaction.Skipped {
		t.Fatalf("skipped compaction = %+v", ended)
	}
	_ = waitFrameType(t, outbound, "get_state")
	noEvent(t, process.Events(), 150*time.Millisecond)
}

func TestAutoRetryStartAndEnd(t *testing.T) {
	process, input, _ := newCompactTestProcess(t)

	feedLine(t, input, `{"type":"auto_retry_start","attempt":1,"maxAttempts":3,"delayMs":500,"errorMessage":"provider overloaded"}`)
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == "error"
	})
	pending, err := events[len(events)-1].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"attempt 1/3", "500ms", "provider overloaded"} {
		if !strings.Contains(pending.Error.Message, want) {
			t.Fatalf("retry error %q missing %q", pending.Error.Message, want)
		}
	}
	if !pending.Error.Retryable {
		t.Fatal("retry wait must be retryable")
	}

	feedLine(t, input, `{"type":"auto_retry_end","success":true,"attempt":1}`)
	noEvent(t, process.Events(), 100*time.Millisecond)

	feedLine(t, input, `{"type":"auto_retry_end","success":false,"attempt":3,"finalError":"still down"}`)
	events = drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == "error"
	})
	exhausted, err := events[len(events)-1].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"retries exhausted", "still down"} {
		if !strings.Contains(exhausted.Error.Message, want) {
			t.Fatalf("exhausted error %q missing %q", exhausted.Error.Message, want)
		}
	}
	if exhausted.Error.Retryable {
		t.Fatal("exhausted retries must not be retryable")
	}
}

func TestAbortRetryCancelledEndIsSilent(t *testing.T) {
	process, input, outbound := newCompactTestProcess(t)

	feedLine(t, input, `{"type":"auto_retry_start","attempt":1,"maxAttempts":3,"delayMs":500,"errorMessage":"provider overloaded"}`)
	_ = drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == "error"
	})

	if err := process.Send(context.Background(), commandSessionControl("abort-retry-1", "s-test", protocol.SessionControlAbortRetry)); err != nil {
		t.Fatalf("send abort_retry: %v", err)
	}
	_ = waitFrameType(t, outbound, "abort_retry")

	feedLine(t, input, `{"id":"abort-retry-1","type":"response","command":"abort_retry","success":true}`)
	feedLine(t, input, `{"type":"auto_retry_end","success":false,"attempt":2,"finalError":"Retry cancelled"}`)
	noEvent(t, process.Events(), 150*time.Millisecond)
}

func TestRejectedAbortRetryKeepsExhaustedError(t *testing.T) {
	process, input, outbound := newCompactTestProcess(t)

	feedLine(t, input, `{"type":"auto_retry_start","attempt":1,"maxAttempts":3,"delayMs":500,"errorMessage":"provider overloaded"}`)
	_ = drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == "error"
	})
	if err := process.Send(context.Background(), commandSessionControl("abort-retry-2", "s-test", protocol.SessionControlAbortRetry)); err != nil {
		t.Fatalf("send abort_retry: %v", err)
	}
	sent := waitFrameType(t, outbound, "abort_retry")
	id, _ := sent["id"].(string)
	feedLine(t, input, `{"id":"`+id+`","type":"response","command":"abort_retry","success":false,"error":"no retry active"}`)

	// The rejected abort must not swallow the real retry failure.
	feedLine(t, input, `{"type":"auto_retry_end","success":false,"attempt":3,"finalError":"still down"}`)
	_ = drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == "error" && strings.Contains(errorMessage(t, event), "retries exhausted")
	})
}

func TestRetryFallbackFrames(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, _ := newTestProcess(t, lines[0].Frame)

	feedLine(t, input, `{"type":"retry_fallback_applied","from":"openai/gpt-5","to":"anthropic/claude","role":"advisor","reason":"Advisor request failed: rate limited"}`)
	event := nextEvent(t, process.Events())
	output, err := event.AsEventCommandOutput()
	if err != nil {
		t.Fatalf("decode fallback output: %v", err)
	}
	for _, want := range []string{"advisor", "openai/gpt-5", "anthropic/claude", "rate limited"} {
		if !strings.Contains(output.Text, want) {
			t.Fatalf("fallback text %q missing %q", output.Text, want)
		}
	}

	feedLine(t, input, `{"type":"retry_fallback_succeeded","model":"anthropic/claude","role":"advisor"}`)
	event = nextEvent(t, process.Events())
	updated, err := event.AsEventSessionUpdated()
	if err != nil {
		t.Fatalf("decode fallback model: %v", err)
	}
	if updated.Model == nil || *updated.Model != "anthropic/claude" {
		t.Fatalf("fallback model = %v", updated.Model)
	}
	state := process.State()
	if state == nil || state.Model == nil || *state.Model != "anthropic/claude" {
		t.Fatalf("fallback state model = %+v", state)
	}

	feedLine(t, input, `{"type":"retry_fallback_succeeded","model":"anthropic/claude","role":"advisor"}`)
	noEvent(t, process.Events(), 150*time.Millisecond)
}

func TestModelChangedRefreshesAndPublishesDiff(t *testing.T) {
	process, input, outbound := newCompactTestProcess(t)

	feedLine(t, input, `{"id":"seed","type":"response","command":"get_state","success":true,"data":{"model":{"id":"gpt-5","provider":"openai"},"thinkingLevel":"low"}}`)
	waitFor(t, func() bool {
		state := process.State()
		return state != nil && state.Model != nil && *state.Model == "openai/gpt-5"
	})

	feedLine(t, input, `{"type":"model_changed"}`)
	sent := waitFrameType(t, outbound, "get_state")
	refreshID, _ := sent["id"].(string)
	feedLine(t, input, `{"id":"`+refreshID+`","type":"response","command":"get_state","success":true,"data":{"model":{"id":"claude-4","provider":"anthropic"},"thinkingLevel":"high"}}`)
	event := nextEvent(t, process.Events())
	updated, err := event.AsEventSessionUpdated()
	if err != nil {
		t.Fatalf("decode model change: %v", err)
	}
	if updated.Model == nil || *updated.Model != "anthropic/claude-4" {
		t.Fatalf("model change = %v", updated.Model)
	}
	if updated.ThinkingLevel == nil || *updated.ThinkingLevel != "high" {
		t.Fatalf("thinking change = %v", updated.ThinkingLevel)
	}

	// A refresh that reports the same configuration stays silent.
	feedLine(t, input, `{"type":"model_changed"}`)
	sent = waitFrameType(t, outbound, "get_state")
	refreshID, _ = sent["id"].(string)
	feedLine(t, input, `{"id":"`+refreshID+`","type":"response","command":"get_state","success":true,"data":{"model":{"id":"claude-4","provider":"anthropic"},"thinkingLevel":"high"}}`)
	noEvent(t, process.Events(), 150*time.Millisecond)
}

func TestThinkingLevelChangedPublishesEffectiveLevel(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, _ := newTestProcess(t, lines[0].Frame)

	feedLine(t, input, `{"type":"thinking_level_changed","thinkingLevel":"high","configured":"high"}`)
	event := nextEvent(t, process.Events())
	updated, err := event.AsEventSessionUpdated()
	if err != nil {
		t.Fatalf("decode thinking change: %v", err)
	}
	if updated.ThinkingLevel == nil || *updated.ThinkingLevel != "high" {
		t.Fatalf("thinking level = %v", updated.ThinkingLevel)
	}
	state := process.State()
	if state == nil || state.ThinkingLevel == nil || *state.ThinkingLevel != "high" {
		t.Fatalf("thinking state = %+v", state)
	}
	if process.configuredThinking != "high" {
		t.Fatalf("configured thinking = %q", process.configuredThinking)
	}

	// The same effective level is not republished.
	feedLine(t, input, `{"type":"thinking_level_changed","thinkingLevel":"high","configured":"high"}`)
	noEvent(t, process.Events(), 150*time.Millisecond)

	// A selector-only change has no effective level and stays silent.
	feedLine(t, input, `{"type":"thinking_level_changed","configured":"max"}`)
	noEvent(t, process.Events(), 150*time.Millisecond)
	if process.configuredThinking != "max" {
		t.Fatalf("configured thinking = %q, want max", process.configuredThinking)
	}

	// `resolved` is the effective level when OMP omits thinkingLevel.
	feedLine(t, input, `{"type":"thinking_level_changed","resolved":"medium"}`)
	event = nextEvent(t, process.Events())
	updated, err = event.AsEventSessionUpdated()
	if err != nil {
		t.Fatalf("decode resolved thinking change: %v", err)
	}
	if updated.ThinkingLevel == nil || *updated.ThinkingLevel != "medium" {
		t.Fatalf("resolved thinking level = %v", updated.ThinkingLevel)
	}
}

func TestTodoAndRuleFramesStaySilent(t *testing.T) {
	process, input, outbound := newCompactTestProcess(t)

	feedLine(t, input, `{"id":"seed","type":"response","command":"get_state","success":true,"data":{"todoPhases":[{"name":"Plan","tasks":[]}]}}`)
	waitFor(t, func() bool {
		state := process.State()
		return state != nil && state.TodoPhases != nil && len(*state.TodoPhases) == 1 && (*state.TodoPhases)[0] == "Plan"
	})

	feedLine(t, input, `{"type":"ttsr_triggered","rules":[{"name":"no-shortcuts","path":"/rules/a.md","content":"x"}]}`)
	feedLine(t, input, `{"type":"todo_reminder","todos":[{"content":"write tests","status":"pending"}],"attempt":1,"maxAttempts":2}`)
	noEvent(t, process.Events(), 150*time.Millisecond)

	feedLine(t, input, `{"type":"todo_auto_clear"}`)
	_ = waitFrameType(t, outbound, "get_state")
	waitFor(t, func() bool {
		state := process.State()
		return state != nil && state.TodoPhases != nil && len(*state.TodoPhases) == 0
	})
}

func TestAbortAndPromptFrame(t *testing.T) {
	process, _, outbound := newCompactTestProcess(t)
	images := []protocol.PromptImage{{Type: "image", Data: "AAAA", MimeType: "image/png"}}

	if err := process.AbortAndPrompt(context.Background(), protocol.CommandPrompt{
		Id: "p-replace", Text: "replacement", Images: &images,
	}); err != nil {
		t.Fatalf("abort_and_prompt: %v", err)
	}
	sent := waitFrameType(t, outbound, "abort_and_prompt")
	if sent["id"] != "p-replace" || sent["message"] != "replacement" {
		t.Fatalf("abort_and_prompt frame = %v", sent)
	}
	list, ok := sent["images"].([]interface{})
	if !ok || len(list) != 1 {
		t.Fatalf("abort_and_prompt images = %v", sent["images"])
	}
	image, _ := list[0].(map[string]interface{})
	if image["data"] != "AAAA" || image["mimeType"] != "image/png" {
		t.Fatalf("abort_and_prompt image = %v", image)
	}

	// An omitted id is generated so the replacement run is addressable.
	if err := process.AbortAndPrompt(context.Background(), protocol.CommandPrompt{Text: "second"}); err != nil {
		t.Fatalf("abort_and_prompt without id: %v", err)
	}
	sent = waitFrameType(t, outbound, "abort_and_prompt")
	id, _ := sent["id"].(string)
	if !strings.HasPrefix(id, "abort-prompt-") {
		t.Fatalf("generated id = %q", id)
	}
	if _, ok := sent["images"]; ok {
		t.Fatalf("abort_and_prompt sent images for a text-only prompt: %v", sent)
	}

	// The frame is an adapter-only capability today: no workspace event and
	// no turn state until core gives it a command path.
	noEvent(t, process.Events(), 100*time.Millisecond)
	process.mu.Lock()
	promptID := process.promptID
	process.mu.Unlock()
	if promptID != "" {
		t.Fatalf("abort_and_prompt claimed turn state: promptID=%q", promptID)
	}
}

func TestSetTodosFrameAndState(t *testing.T) {
	process, input, outbound := newCompactTestProcess(t)

	phases := []TodoPhase{
		{Name: "Plan", Tasks: []TodoItem{{Content: "write tests", Status: "pending"}}},
		{Name: "Build"},
	}
	if err := process.SetTodos(context.Background(), phases); err != nil {
		t.Fatalf("set_todos: %v", err)
	}
	sent := waitFrameType(t, outbound, "set_todos")
	id, _ := sent["id"].(string)
	if id == "" {
		t.Fatal("set_todos frame has no id")
	}
	list, ok := sent["phases"].([]interface{})
	if !ok || len(list) != 2 {
		t.Fatalf("set_todos phases = %v", sent["phases"])
	}
	first, _ := list[0].(map[string]interface{})
	if first["name"] != "Plan" {
		t.Fatalf("first phase = %v", first)
	}
	tasks, _ := first["tasks"].([]interface{})
	if len(tasks) != 1 {
		t.Fatalf("first phase tasks = %v", first["tasks"])
	}
	task, _ := tasks[0].(map[string]interface{})
	if task["content"] != "write tests" || task["status"] != "pending" {
		t.Fatalf("first task = %v", task)
	}
	second, _ := list[1].(map[string]interface{})
	empty, ok := second["tasks"].([]interface{})
	if !ok || len(empty) != 0 {
		t.Fatalf("second phase tasks = %v, want empty array", second["tasks"])
	}

	feedLine(t, input, `{"id":"`+id+`","type":"response","command":"set_todos","success":true,"data":{"todoPhases":[{"name":"Plan","tasks":[{"content":"write tests","status":"pending"}]}]}}`)
	waitFor(t, func() bool {
		state := process.State()
		return state != nil && state.TodoPhases != nil && len(*state.TodoPhases) == 1 && (*state.TodoPhases)[0] == "Plan"
	})

	// Clearing sends an empty array rather than null; a rejection surfaces.
	if err := process.SetTodos(context.Background(), nil); err != nil {
		t.Fatalf("set_todos clear: %v", err)
	}
	sent = waitFrameType(t, outbound, "set_todos")
	id, _ = sent["id"].(string)
	cleared, ok := sent["phases"].([]interface{})
	if !ok || len(cleared) != 0 {
		t.Fatalf("cleared phases = %v, want empty array", sent["phases"])
	}
	feedLine(t, input, `{"id":"`+id+`","type":"response","command":"set_todos","success":false,"error":"invalid todo status"}`)
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == "error"
	})
	if !strings.Contains(errorMessage(t, events[len(events)-1]), "invalid todo status") {
		t.Fatalf("set_todos error = %v", events[len(events)-1])
	}
}

func errorMessage(t *testing.T, event protocol.Event) string {
	t.Helper()
	failure, err := event.AsEventError()
	if err != nil {
		t.Fatalf("decode error event: %v", err)
	}
	return failure.Error.Message
}
