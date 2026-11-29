package pi

import (
	"io"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestExtensionErrorMapsToWorkspaceError(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	feed(t, process, `{"type":"extension_error","extensionPath":"/opt/ext.ts","event":"tool_call","error":"boom"}`)
	events := drain(process)
	assertEventTypes(t, events, []string{"error"})
	failure, err := events[0].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"/opt/ext.ts", "tool_call", "boom"} {
		if !strings.Contains(failure.Error.Message, want) {
			t.Fatalf("message %q missing %q", failure.Error.Message, want)
		}
	}
	if failure.Error.Retryable {
		t.Fatal("extension errors are not retryable")
	}
}

func TestAutoRetryStartIsRetryableNoticeAndSuccessIsSilent(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	feed(t, process, `{"type":"auto_retry_start","attempt":1,"maxAttempts":3,"delayMs":2000,"errorMessage":"529 overloaded"}`)
	events := drain(process)
	assertEventTypes(t, events, []string{"error"})
	notice, err := events[0].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	if !notice.Error.Retryable || !strings.Contains(notice.Error.Message, "1/3") || !strings.Contains(notice.Error.Message, "529") {
		t.Fatalf("retry notice = %+v", notice.Error)
	}
	// A successful retry must not invent a success event.
	feed(t, process, `{"type":"auto_retry_end","success":true,"attempt":2}`)
	if silent := drain(process); len(silent) != 0 {
		t.Fatalf("successful retry emitted %d events", len(silent))
	}
	// Retries must not fail the turn when they later succeed.
	if process.lastError != "" {
		t.Fatalf("lastError = %q, want empty", process.lastError)
	}
}

func TestAutoRetryFinalFailureReportsError(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	feed(t, process, `{"type":"auto_retry_end","success":false,"attempt":3,"finalError":"provider down"}`)
	events := drain(process)
	assertEventTypes(t, events, []string{"error"})
	failure, err := events[0].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	if failure.Error.Retryable || !strings.Contains(failure.Error.Message, "provider down") {
		t.Fatalf("final retry error = %+v", failure.Error)
	}
}

func TestCompactionOnlyRefreshesStateOnSuccess(t *testing.T) {
	process, collector := newWritableProcess(t)
	feed(t, process, `{"type":"manual_compaction_start","reason":"manual"}`)
	startEvents := drain(process)
	assertEventTypes(t, startEvents, []string{"compaction.updated"})
	started, err := startEvents[0].AsEventCompaction()
	if err != nil || started.Phase != protocol.Started {
		t.Fatalf("compaction start = %+v, %v", started, err)
	}
	feed(t, process, `{"type":"auto_compaction_end","reason":"threshold","result":{"summary":"s"},"aborted":false,"willRetry":false}`)
	endEvents := drain(process)
	assertEventTypes(t, endEvents, []string{"compaction.updated"})
	ended, err := endEvents[0].AsEventCompaction()
	if err != nil || ended.Phase != protocol.Ended || ended.Compaction.Summary == nil {
		t.Fatalf("compaction end = %+v, %v", ended, err)
	}
	var sawState bool
	for _, frame := range collector.frames(t) {
		if frame["type"] == "get_state" {
			sawState = true
		}
	}
	if !sawState {
		t.Fatalf("successful compaction did not refresh state: %v", collector.frames(t))
	}
}

func TestCompactionFailureReportsError(t *testing.T) {
	process, _ := newWritableProcess(t)
	feed(t, process, `{"type":"compaction_end","reason":"overflow","aborted":false,"errorMessage":"Context overflow recovery failed: boom"}`)
	events := drain(process)
	assertEventTypes(t, events, []string{"compaction.updated", "error"})
	failure, err := events[1].AsEventError()
	if err != nil {
		t.Fatal(err)
	}
	if failure.Error.Message != "Context overflow recovery failed: boom" || failure.Error.Retryable {
		t.Fatalf("compaction error = %+v", failure.Error)
	}
}

func TestAbortedCompactionIsNotAnError(t *testing.T) {
	process, _ := newWritableProcess(t)
	feed(t, process, `{"type":"compaction_end","reason":"manual","aborted":true}`)
	events := drain(process)
	assertEventTypes(t, events, []string{"compaction.updated"})
	ended, err := events[0].AsEventCompaction()
	if err != nil || ended.Compaction.Aborted == nil || !*ended.Compaction.Aborted {
		t.Fatalf("aborted compaction = %+v, %v", ended, err)
	}
}
