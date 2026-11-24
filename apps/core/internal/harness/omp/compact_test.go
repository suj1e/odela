package omp

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

var _ harness.Compactor = (*Process)(nil)

// newCompactTestProcess consumes the four bootstrap frames newTestProcess
// writes during the handshake.
func newCompactTestProcess(t *testing.T) (*Process, io.Writer, <-chan json.RawMessage) {
	t.Helper()
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	for range 4 {
		_ = waitOutbound(t, outbound)
	}
	return process, input, outbound
}

func startCompact(t *testing.T, process *Process, ctx context.Context, instructions string) <-chan error {
	t.Helper()
	done := make(chan error, 1)
	go func() {
		done <- process.Compact(ctx, instructions)
	}()
	return done
}

func writeFrame(t *testing.T, input io.Writer, frame string) {
	t.Helper()
	if _, err := input.Write([]byte(frame + "\n")); err != nil {
		t.Fatalf("write frame: %v", err)
	}
}

func TestCompactFrameShapeAndIDCorrelation(t *testing.T) {
	process, input, outbound := newCompactTestProcess(t)
	done := startCompact(t, process, context.Background(), "Focus on code changes")

	sent := waitOutbound(t, outbound)
	if sent["type"] != "compact" || sent["id"] == "" {
		t.Fatalf("compact frame = %v, want type compact with id", sent)
	}
	if sent["customInstructions"] != "Focus on code changes" {
		t.Fatalf("customInstructions = %v", sent["customInstructions"])
	}
	id, _ := sent["id"].(string)

	// A response for another id must not resolve the call.
	writeFrame(t, input, `{"type":"response","id":"compact-other","command":"compact","success":true}`)
	select {
	case err := <-done:
		t.Fatalf("wrong id completed Compact: %v", err)
	case <-time.After(100 * time.Millisecond):
	}

	writeFrame(t, input, `{"type":"response","id":"`+id+`","command":"compact","success":true,"data":{"summary":"summarized","firstKeptEntryId":"entry-1","tokensBefore":1200}}`)
	if err := <-done; err != nil {
		t.Fatalf("compact: %v", err)
	}
}

func TestCompactOmitsEmptyInstructions(t *testing.T) {
	process, input, outbound := newCompactTestProcess(t)
	done := startCompact(t, process, context.Background(), "")

	sent := waitOutbound(t, outbound)
	if sent["type"] != "compact" {
		t.Fatalf("frame = %v, want compact", sent)
	}
	if _, ok := sent["customInstructions"]; ok {
		t.Fatalf("customInstructions present for empty instructions: %v", sent)
	}
	id, _ := sent["id"].(string)
	writeFrame(t, input, `{"type":"response","id":"`+id+`","command":"compact","success":true,"data":{}}`)
	if err := <-done; err != nil {
		t.Fatalf("compact: %v", err)
	}
}

func TestCompactReturnsFailure(t *testing.T) {
	process, input, outbound := newCompactTestProcess(t)
	done := startCompact(t, process, context.Background(), "")

	sent := waitOutbound(t, outbound)
	id, _ := sent["id"].(string)
	writeFrame(t, input, `{"type":"response","id":"`+id+`","command":"compact","success":false,"error":"nothing to compact"}`)

	err := <-done
	if err == nil {
		t.Fatal("compact returned nil for a rejected response")
	}
	if !strings.Contains(err.Error(), "nothing to compact") {
		t.Fatalf("error = %v, want OMP detail", err)
	}
}

func TestCompactCancellation(t *testing.T) {
	process, input, outbound := newCompactTestProcess(t)
	ctx, cancel := context.WithCancel(context.Background())
	done := startCompact(t, process, ctx, "")

	sent := waitOutbound(t, outbound)
	id, _ := sent["id"].(string)
	cancel()

	err := <-done
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("error = %v, want context.Canceled", err)
	}

	// A late response must not become an uncorrelated workspace error.
	writeFrame(t, input, `{"type":"response","id":"`+id+`","command":"compact","success":false,"error":"aborted"}`)
	select {
	case event := <-process.Events():
		t.Fatalf("late compact response produced event %q", eventType(t, event))
	case <-time.After(100 * time.Millisecond):
	}
}

func TestCompactFailsWhenProcessEnds(t *testing.T) {
	process, _, outbound := newCompactTestProcess(t)
	done := startCompact(t, process, context.Background(), "")

	_ = waitOutbound(t, outbound)
	if err := process.Close(context.Background()); err != nil {
		t.Fatalf("close: %v", err)
	}

	select {
	case err := <-done:
		if err == nil {
			t.Fatal("compact reported success after the process ended")
		}
	case <-time.After(eventTimeout):
		t.Fatal("compact hung after the process ended")
	}
}

func TestCompactionCapability(t *testing.T) {
	if !New(Config{}).Capabilities().Compaction {
		t.Fatal("OMP capabilities do not advertise compaction")
	}
}
