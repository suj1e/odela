package pi

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"testing"
	"time"
)

func TestCapabilitiesAdvertiseRuntimeControl(t *testing.T) {
	if !New(Config{}).Capabilities().RuntimeControl {
		t.Fatal("Pi capabilities do not declare RuntimeControl")
	}
}

func TestSendSessionControlEncodesPiCommands(t *testing.T) {
	process, collector := newWritableProcess(t)
	cases := []struct {
		raw     string
		typ     string
		enabled interface{}
		mode    interface{}
	}{
		{
			raw:     `{"id":"c1","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"auto-compaction","enabled":true}`,
			typ:     "set_auto_compaction",
			enabled: true,
		},
		{
			raw:     `{"id":"c2","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"auto-retry","enabled":false}`,
			typ:     "set_auto_retry",
			enabled: false,
		},
		{
			raw: `{"id":"c3","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"abort-retry"}`,
			typ: "abort_retry",
		},
		{
			raw:  `{"id":"c4","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"steering-mode","mode":"all"}`,
			typ:  "set_steering_mode",
			mode: "all",
		},
		{
			raw:  `{"id":"c5","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"follow-up-mode","mode":"one-at-a-time"}`,
			typ:  "set_follow_up_mode",
			mode: "one-at-a-time",
		},
		{
			raw: `{"id":"c6","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"cycle-model"}`,
			typ: "cycle_model",
		},
		{
			raw: `{"id":"c7","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"cycle-thinking"}`,
			typ: "cycle_thinking_level",
		},
	}
	for index, test := range cases {
		if err := process.Send(context.Background(), command(t, test.raw)); err != nil {
			t.Fatalf("%s: %v", test.typ, err)
		}
		frames := collector.frames(t)
		if len(frames) != index+1 {
			t.Fatalf("frames = %d, want %d", len(frames), index+1)
		}
		frame := frames[index]
		if frame["type"] != test.typ || frame["id"] != "c"+strconv.Itoa(index+1) {
			t.Fatalf("%s frame = %v", test.typ, frame)
		}
		if test.enabled != nil && frame["enabled"] != test.enabled {
			t.Fatalf("%s enabled = %v, want %v", test.typ, frame["enabled"], test.enabled)
		}
		if test.mode != nil && frame["mode"] != test.mode {
			t.Fatalf("%s mode = %v, want %v", test.typ, frame["mode"], test.mode)
		}
	}
}

func TestSendSessionControlRejectsMissingAndUnsupportedInputs(t *testing.T) {
	process, collector := newWritableProcess(t)
	cases := []struct {
		raw         string
		unsupported bool
	}{
		{raw: `{"id":"c1","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"auto-compaction"}`},
		{raw: `{"id":"c2","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"auto-retry"}`},
		{raw: `{"id":"c3","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"steering-mode"}`},
		{raw: `{"id":"c4","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"follow-up-mode","mode":"sometimes"}`},
		{raw: `{"id":"c5","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"fast-mode","enabled":true}`, unsupported: true},
		{raw: `{"id":"c6","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"interrupt-mode","mode":"wait"}`, unsupported: true},
		{raw: `{"id":"c7","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"cache-warming","mode":"on"}`, unsupported: true},
	}
	for _, test := range cases {
		err := process.Send(context.Background(), command(t, test.raw))
		if err == nil {
			t.Fatalf("send %s succeeded", test.raw)
		}
		if test.unsupported && !errors.Is(err, ErrUnsupportedCommand) {
			t.Fatalf("send %s error = %v, want ErrUnsupportedCommand", test.raw, err)
		}
	}
	if frames := collector.frames(t); len(frames) != 0 {
		t.Fatalf("rejected controls wrote frames: %v", frames)
	}
}

func TestSessionControlResponsesApplyStateAfterSuccess(t *testing.T) {
	process, _ := newWritableProcess(t)
	feed(t, process,
		`{"id":"s1","type":"response","command":"get_state","success":true,"data":{
			"autoCompactionEnabled":true,
			"steeringMode":"one-at-a-time",
			"followUpMode":"one-at-a-time"
		}}`,
	)
	drain(process)

	sendControl(t, process, `{"id":"c1","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"auto-compaction","enabled":false}`)
	feed(t, process, `{"id":"c1","type":"response","command":"set_auto_compaction","success":true}`)
	if state := process.State(); state.AutoCompactionEnabled == nil || *state.AutoCompactionEnabled {
		t.Fatalf("autoCompactionEnabled = %v, want false", state.AutoCompactionEnabled)
	}

	sendControl(t, process, `{"id":"c2","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"auto-retry","enabled":true}`)
	feed(t, process, `{"id":"c2","type":"response","command":"set_auto_retry","success":true}`)
	if state := process.State(); state.AutoRetryEnabled == nil || !*state.AutoRetryEnabled {
		t.Fatalf("autoRetryEnabled = %v, want true", state.AutoRetryEnabled)
	}

	sendControl(t, process, `{"id":"c3","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"steering-mode","mode":"all"}`)
	feed(t, process, `{"id":"c3","type":"response","command":"set_steering_mode","success":true}`)
	if state := process.State(); state.SteeringMode == nil || *state.SteeringMode != "all" {
		t.Fatalf("steeringMode = %v, want all", state.SteeringMode)
	}

	sendControl(t, process, `{"id":"c4","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"follow-up-mode","mode":"all"}`)
	feed(t, process, `{"id":"c4","type":"response","command":"set_follow_up_mode","success":true}`)
	if state := process.State(); state.FollowUpMode == nil || *state.FollowUpMode != "all" {
		t.Fatalf("followUpMode = %v, want all", state.FollowUpMode)
	}

	if events := drain(process); len(events) != 0 {
		t.Fatalf("successful runtime controls emitted events: %v", events)
	}
}

func TestSessionControlFailureKeepsStateAndEmitsError(t *testing.T) {
	process, _ := newWritableProcess(t)
	feed(t, process,
		`{"id":"s1","type":"response","command":"get_state","success":true,"data":{"autoCompactionEnabled":true,"steeringMode":"all"}}`,
	)
	drain(process)

	sendControl(t, process, `{"id":"c1","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"auto-compaction","enabled":false}`)
	feed(t, process, `{"id":"c1","type":"response","command":"set_auto_compaction","success":false,"error":"settings are read-only"}`)
	events := drain(process)
	assertEventTypes(t, events, []string{"error"})
	failure, err := events[0].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(failure.Error.Message, "set_auto_compaction") || !strings.Contains(failure.Error.Message, "read-only") {
		t.Fatalf("error = %q", failure.Error.Message)
	}
	if state := process.State(); state.AutoCompactionEnabled == nil || !*state.AutoCompactionEnabled {
		t.Fatalf("failed control changed state: %v", state.AutoCompactionEnabled)
	}
}

func TestCycleModelResponseUpdatesModelAndThinking(t *testing.T) {
	process, _ := newWritableProcess(t)
	feed(t, process,
		`{"id":"s1","type":"response","command":"get_state","success":true,"data":{
			"model":{"id":"claude-x","provider":"anthropic"},
			"thinkingLevel":"low"
		}}`,
	)
	drain(process)

	sendControl(t, process, `{"id":"c1","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"cycle-model"}`)
	feed(t, process, `{"id":"c1","type":"response","command":"cycle_model","success":true,"data":{
		"model":{"id":"glm-5.3","provider":"zhipu","name":"GLM-5.3"},
		"thinkingLevel":"high",
		"isScoped":false
	}}`)
	events := drain(process)
	assertEventTypes(t, events, []string{"session.updated"})
	updated, err := events[0].AsEventSessionUpdated()
	if err != nil {
		t.Fatal(err)
	}
	if updated.Model == nil || *updated.Model != "zhipu/glm-5.3" {
		t.Fatalf("model = %v", updated.Model)
	}
	if updated.ThinkingLevel == nil || *updated.ThinkingLevel != "high" {
		t.Fatalf("thinking = %v", updated.ThinkingLevel)
	}
	state := process.State()
	if state.Model == nil || *state.Model != "zhipu/glm-5.3" || state.ThinkingLevel == nil || *state.ThinkingLevel != "high" {
		t.Fatalf("state = %+v", state)
	}
}

func TestCycleNullResponsesAreNoOps(t *testing.T) {
	process, _ := newWritableProcess(t)
	feed(t, process,
		`{"id":"s1","type":"response","command":"get_state","success":true,"data":{
			"model":{"id":"only","provider":"local"},
			"thinkingLevel":"off"
		}}`,
	)
	drain(process)

	sendControl(t, process, `{"id":"c1","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"cycle-model"}`)
	feed(t, process, `{"id":"c1","type":"response","command":"cycle_model","success":true,"data":null}`)
	sendControl(t, process, `{"id":"c2","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"cycle-thinking"}`)
	feed(t, process, `{"id":"c2","type":"response","command":"cycle_thinking_level","success":true,"data":null}`)
	if events := drain(process); len(events) != 0 {
		t.Fatalf("null cycles emitted events: %v", events)
	}
	state := process.State()
	if state.Model == nil || *state.Model != "local/only" || state.ThinkingLevel == nil || *state.ThinkingLevel != "off" {
		t.Fatalf("state = %+v", state)
	}
}

func TestCycleThinkingResponseUpdatesLevel(t *testing.T) {
	process, _ := newWritableProcess(t)
	feed(t, process, `{"id":"s1","type":"response","command":"get_state","success":true,"data":{"thinkingLevel":"low"}}`)
	drain(process)

	sendControl(t, process, `{"id":"c1","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"cycle-thinking"}`)
	feed(t, process, `{"id":"c1","type":"response","command":"cycle_thinking_level","success":true,"data":{"level":"xhigh"}}`)
	events := drain(process)
	assertEventTypes(t, events, []string{"session.updated"})
	updated, err := events[0].AsEventSessionUpdated()
	if err != nil {
		t.Fatal(err)
	}
	if updated.Model != nil {
		t.Fatalf("cycle thinking changed model: %v", updated.Model)
	}
	if updated.ThinkingLevel == nil || *updated.ThinkingLevel != "xhigh" {
		t.Fatalf("thinking = %v", updated.ThinkingLevel)
	}
}

func TestAbortRetryCancellationIsNotAnError(t *testing.T) {
	process, _ := newWritableProcess(t)
	sendControl(t, process, `{"id":"c1","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"abort-retry"}`)
	feed(t, process,
		`{"id":"c1","type":"response","command":"abort_retry","success":true}`,
		`{"type":"auto_retry_end","success":false,"attempt":2,"finalError":"Retry cancelled"}`,
	)
	if events := drain(process); len(events) != 0 {
		t.Fatalf("cancelled retry emitted events: %v", events)
	}

	// A real retry failure still surfaces.
	feed(t, process, `{"type":"auto_retry_end","success":false,"attempt":3,"finalError":"provider down"}`)
	events := drain(process)
	assertEventTypes(t, events, []string{"error"})
	failure, err := events[0].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(failure.Error.Message, "provider down") {
		t.Fatalf("error = %q", failure.Error.Message)
	}
}

func TestAvailableThinkingLevels(t *testing.T) {
	process, collector := newWritableProcess(t)
	type reply struct {
		levels []string
		err    error
	}
	done := make(chan reply, 1)
	go func() {
		levels, err := process.AvailableThinkingLevels(context.Background())
		done <- reply{levels: levels, err: err}
	}()
	request := waitOutboundFrame(t, collector, "get_available_thinking_levels")
	id, _ := request["id"].(string)
	if id == "" {
		t.Fatal("thinking-level request has no id")
	}
	feed(t, process, `{"id":"`+id+`","type":"response","command":"get_available_thinking_levels","success":true,"data":{"levels":["off","low","medium","high","xhigh","max"]}}`)

	select {
	case result := <-done:
		if result.err != nil {
			t.Fatal(result.err)
		}
		if strings.Join(result.levels, ",") != "off,low,medium,high,xhigh,max" {
			t.Fatalf("levels = %v", result.levels)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("thinking levels timed out")
	}
}

func TestAvailableThinkingLevelsFailure(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := make(chan error, 1)
	go func() {
		_, err := process.AvailableThinkingLevels(context.Background())
		done <- err
	}()
	request := waitOutboundFrame(t, collector, "get_available_thinking_levels")
	id, _ := request["id"].(string)
	feed(t, process, `{"id":"`+id+`","type":"response","command":"get_available_thinking_levels","success":false,"error":"no model selected"}`)

	select {
	case err := <-done:
		if err == nil || !strings.Contains(err.Error(), "no model selected") {
			t.Fatalf("error = %v", err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("thinking levels timed out")
	}
}

func TestNewSessionRefreshesNativeState(t *testing.T) {
	process, collector := newWritableProcess(t)
	feed(t, process,
		`{"id":"s1","type":"response","command":"get_state","success":true,"data":{
			"model":{"id":"old","provider":"p"},
			"sessionFile":"/tmp/old.jsonl",
			"sessionId":"old-id",
			"sessionName":"old name"
		}}`,
	)
	drain(process)

	type reply struct {
		cancelled bool
		err       error
	}
	done := make(chan reply, 1)
	go func() {
		cancelled, err := process.NewSession(context.Background(), "/tmp/parent.jsonl")
		done <- reply{cancelled: cancelled, err: err}
	}()
	request := waitOutboundFrame(t, collector, "new_session")
	if request["parentSession"] != "/tmp/parent.jsonl" {
		t.Fatalf("new_session frame = %v", request)
	}
	id, _ := request["id"].(string)
	feed(t, process, `{"id":"`+id+`","type":"response","command":"new_session","success":true,"data":{"cancelled":false}}`)

	stateRequest := waitOutboundFrame(t, collector, "get_state")
	stateID, _ := stateRequest["id"].(string)
	feed(t, process, `{"id":"`+stateID+`","type":"response","command":"get_state","success":true,"data":{
		"model":{"id":"new-model","provider":"p"},
		"thinkingLevel":"medium",
		"sessionFile":"/tmp/new.jsonl",
		"sessionId":"new-id",
		"sessionName":"new name"
	}}`)

	select {
	case result := <-done:
		if result.err != nil {
			t.Fatal(result.err)
		}
		if result.cancelled {
			t.Fatal("new_session reported cancelled")
		}
	case <-time.After(3 * time.Second):
		t.Fatal("new session timed out")
	}
	if got := process.NativeSessionFile(); got != "/tmp/new.jsonl" {
		t.Fatalf("native file = %q", got)
	}
	if state := process.State(); state.Model == nil || *state.Model != "p/new-model" {
		t.Fatalf("state = %+v", state)
	}
}

func TestNewSessionCancelledDoesNotRefresh(t *testing.T) {
	process, collector := newWritableProcess(t)
	feed(t, process,
		`{"id":"s1","type":"response","command":"get_state","success":true,"data":{"sessionFile":"/tmp/old.jsonl"}}`,
	)
	drain(process)

	type reply struct {
		cancelled bool
		err       error
	}
	done := make(chan reply, 1)
	go func() {
		cancelled, err := process.NewSession(context.Background(), "")
		done <- reply{cancelled: cancelled, err: err}
	}()
	request := waitOutboundFrame(t, collector, "new_session")
	id, _ := request["id"].(string)
	feed(t, process, `{"id":"`+id+`","type":"response","command":"new_session","success":true,"data":{"cancelled":true}}`)

	select {
	case result := <-done:
		if result.err != nil {
			t.Fatal(result.err)
		}
		if !result.cancelled {
			t.Fatal("new_session did not report cancellation")
		}
	case <-time.After(3 * time.Second):
		t.Fatal("new session timed out")
	}
	if got := process.NativeSessionFile(); got != "/tmp/old.jsonl" {
		t.Fatalf("cancelled new session changed native file: %q", got)
	}
	for _, frame := range collector.frames(t) {
		if frame["type"] == "get_state" {
			t.Fatalf("cancelled new session refreshed state: %v", collector.frames(t))
		}
	}
}

func sendControl(t *testing.T, process *Process, raw string) {
	t.Helper()
	if err := process.Send(context.Background(), command(t, raw)); err != nil {
		t.Fatalf("session.control: %v", err)
	}
}

func TestRetryAbortOnlySuppressesTheActiveRetry(t *testing.T) {
	process, _ := newWritableProcess(t)
	feed(t, process, `{"type":"auto_retry_start","attempt":1,"maxAttempts":3,"delayMs":1000,"errorMessage":"overloaded"}`)
	if events := drain(process); len(events) != 1 {
		t.Fatalf("retry start events = %v", events)
	}

	sendControl(t, process, `{"id":"c1","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"abort-retry"}`)
	feed(t, process,
		`{"id":"c1","type":"response","command":"abort_retry","success":true}`,
		`{"type":"auto_retry_end","success":false,"attempt":1,"finalError":"Retry cancelled"}`,
	)
	if events := drain(process); len(events) != 0 {
		t.Fatalf("cancelled retry emitted events: %v", events)
	}

	// The next retry generation must report its own terminal failure.
	feed(t, process, `{"type":"auto_retry_start","attempt":1,"maxAttempts":3,"delayMs":1000,"errorMessage":"overloaded"}`)
	drain(process)
	feed(t, process, `{"type":"auto_retry_end","success":false,"attempt":3,"finalError":"provider down"}`)
	events := drain(process)
	assertEventTypes(t, events, []string{"error"})
	failure, err := events[0].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(failure.Error.Message, "provider down") {
		t.Fatalf("error = %q", failure.Error.Message)
	}
}
