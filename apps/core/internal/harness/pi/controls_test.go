package pi

import (
	"context"
	"errors"
	"strings"
	"testing"
)

func TestCapabilitiesAdvertiseRuntimeControl(t *testing.T) {
	capabilities := New(Config{}).Capabilities()
	if !capabilities.RuntimeControl {
		t.Fatal("Pi capabilities do not declare RuntimeControl")
	}
	if len(capabilities.RuntimeControls) != 2 {
		t.Fatalf("runtime controls = %v, want abort-retry and cycle-thinking", capabilities.RuntimeControls)
	}
}

func TestSendSessionControlEncodesPiCommands(t *testing.T) {
	process, collector := newWritableProcess(t)
	cases := []struct {
		raw string
		typ string
	}{
		{
			raw: `{"id":"c1","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"abort-retry"}`,
			typ: "abort_retry",
		},
		{
			raw: `{"id":"c2","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"cycle-thinking"}`,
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
		if frame["type"] != test.typ {
			t.Fatalf("%s frame = %v", test.typ, frame)
		}
	}
}

func TestSendSessionControlRejectsUnsupportedInputs(t *testing.T) {
	process, collector := newWritableProcess(t)
	for index, op := range []string{
		"auto-compaction",
		"auto-retry",
		"steering-mode",
		"follow-up-mode",
		"cycle-model",
		"fast-mode",
		"cache-warming",
	} {
		raw := `{"id":"c` + string(rune('1'+index)) + `","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"` + op + `"}`
		err := process.Send(context.Background(), command(t, raw))
		if !errors.Is(err, ErrUnsupportedCommand) {
			t.Fatalf("send %s error = %v, want ErrUnsupportedCommand", op, err)
		}
	}
	if frames := collector.frames(t); len(frames) != 0 {
		t.Fatalf("rejected controls wrote frames: %v", frames)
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
	if updated.ThinkingLevel == nil || *updated.ThinkingLevel != "xhigh" {
		t.Fatalf("thinking = %v", updated.ThinkingLevel)
	}
}

func TestAbortRetryCancellationIsNotAnError(t *testing.T) {
	process, _ := newWritableProcess(t)
	feed(t, process, `{"type":"auto_retry_start","attempt":1,"maxAttempts":3,"delayMs":1000,"errorMessage":"overloaded"}`)
	started := drain(process)
	assertEventTypes(t, started, []string{"retry.updated"})

	sendControl(t, process, `{"id":"c1","type":"session.control","protocolVersion":"1","sessionId":"session-test","op":"abort-retry"}`)
	feed(t, process,
		`{"id":"c1","type":"response","command":"abort_retry","success":true}`,
		`{"type":"auto_retry_end","success":false,"attempt":1,"finalError":"Retry cancelled"}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"retry.updated"})
	retry, err := events[0].AsEventRetry()
	if err != nil {
		t.Fatal(err)
	}
	if retry.Retry.Status != "cancelled" || retry.Retry.Active {
		t.Fatalf("cancelled retry = %+v", retry.Retry)
	}

	// A real retry failure still surfaces as a failed retry event and an error.
	feed(t, process, `{"type":"auto_retry_start","attempt":1,"maxAttempts":3,"delayMs":1000,"errorMessage":"overloaded"}`)
	drain(process)
	feed(t, process, `{"type":"auto_retry_end","success":false,"attempt":3,"finalError":"provider down"}`)
	failed := drain(process)
	assertEventTypes(t, failed, []string{"retry.updated", "error"})
	retryEvent, err := failed[0].AsEventRetry()
	if err != nil {
		t.Fatal(err)
	}
	if retryEvent.Retry.Status != "failed" || retryEvent.Retry.Error == nil || !strings.Contains(*retryEvent.Retry.Error, "provider down") {
		t.Fatalf("failed retry = %+v", retryEvent.Retry)
	}
	failure, err := failed[1].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	if failure.Error.Retryable || !strings.Contains(failure.Error.Message, "provider down") {
		t.Fatalf("error = %+v", failure.Error)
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
	events := drain(process)
	assertEventTypes(t, events, []string{"retry.updated"})
	if retry, _ := events[0].AsEventRetry(); retry.Retry.Status != "cancelled" {
		t.Fatalf("cancelled retry = %+v", retry.Retry)
	}

	// The next retry generation must report its own terminal failure.
	feed(t, process, `{"type":"auto_retry_start","attempt":1,"maxAttempts":3,"delayMs":1000,"errorMessage":"overloaded"}`)
	drain(process)
	feed(t, process, `{"type":"auto_retry_end","success":false,"attempt":3,"finalError":"provider down"}`)
	events = drain(process)
	assertEventTypes(t, events, []string{"retry.updated", "error"})
	failure, err := events[1].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(failure.Error.Message, "provider down") {
		t.Fatalf("error = %q", failure.Error.Message)
	}
}

func TestRetryStateSurvivesGetStateRefresh(t *testing.T) {
	process, _ := newWritableProcess(t)
	feed(t, process, `{"type":"auto_retry_start","attempt":2,"maxAttempts":3,"delayMs":500,"errorMessage":"overloaded"}`)
	drain(process)
	feed(t, process, `{"id":"s1","type":"response","command":"get_state","success":true,"data":{"model":{"id":"m","provider":"p"}}}`)
	drain(process)
	state := process.State()
	if state == nil || state.Retry == nil || state.Retry.Status != "waiting" || state.Retry.Attempt == nil || *state.Retry.Attempt != 2 {
		t.Fatalf("retry state = %+v", state)
	}
}

func sendControl(t *testing.T, process *Process, raw string) {
	t.Helper()
	if err := process.Send(context.Background(), command(t, raw)); err != nil {
		t.Fatalf("session.control: %v", err)
	}
}
