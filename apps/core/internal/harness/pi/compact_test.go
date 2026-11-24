package pi

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"
)

func startCompact(t *testing.T, process *Process, customInstructions string) <-chan error {
	t.Helper()
	done := make(chan error, 1)
	go func() {
		done <- process.Compact(context.Background(), customInstructions)
	}()
	return done
}

func awaitCompact(t *testing.T, done <-chan error) error {
	t.Helper()
	select {
	case err := <-done:
		return err
	case <-time.After(3 * time.Second):
		t.Fatal("compaction timed out")
		return nil
	}
}

func TestCompactEncodesCustomInstructions(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startCompact(t, process, "Focus on code changes")
	request := waitOutboundFrame(t, collector, "compact")
	id, _ := request["id"].(string)
	if id == "" {
		t.Fatal("compact request has no id")
	}
	if request["customInstructions"] != "Focus on code changes" {
		t.Fatalf("customInstructions = %v", request["customInstructions"])
	}
	feed(t, process, fmt.Sprintf(
		`{"id":%q,"type":"response","command":"compact","success":true,"data":{"summary":"Summary","firstKeptEntryId":"abc123","tokensBefore":150000,"estimatedTokensAfter":32000}}`,
		id,
	))
	if err := awaitCompact(t, done); err != nil {
		t.Fatalf("compact: %v", err)
	}
}

func TestCompactOmitsEmptyCustomInstructions(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startCompact(t, process, "")
	request := waitOutboundFrame(t, collector, "compact")
	if _, present := request["customInstructions"]; present {
		t.Fatalf("empty customInstructions should be omitted: %v", request)
	}
	id, _ := request["id"].(string)
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"compact","success":true}`, id))
	if err := awaitCompact(t, done); err != nil {
		t.Fatalf("compact: %v", err)
	}
}

func TestCompactSuccessRefreshesState(t *testing.T) {
	process, collector := newWritableProcess(t)
	feed(t, process,
		`{"id":"stats-1","type":"response","command":"get_session_stats","success":true,"data":{"contextUsage":{"tokens":150000,"contextWindow":200000,"percent":75}}}`,
	)
	done := startCompact(t, process, "")
	request := waitOutboundFrame(t, collector, "compact")
	id, _ := request["id"].(string)
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"compact","success":true}`, id))
	if err := awaitCompact(t, done); err != nil {
		t.Fatalf("compact: %v", err)
	}

	var stateFrame, statsFrame map[string]interface{}
	for _, frame := range collector.frames(t) {
		switch frame["type"] {
		case "get_state":
			stateFrame = frame
		case "get_session_stats":
			statsFrame = frame
		}
	}
	if stateFrame == nil || statsFrame == nil {
		t.Fatalf("compaction did not refresh state: %v", collector.frames(t))
	}
	stateID, _ := stateFrame["id"].(string)
	statsID, _ := statsFrame["id"].(string)
	feed(t, process,
		fmt.Sprintf(`{"id":%q,"type":"response","command":"get_state","success":true,"data":{"model":{"id":"claude-x","provider":"anthropic"},"thinkingLevel":"high"}}`, stateID),
		fmt.Sprintf(`{"id":%q,"type":"response","command":"get_session_stats","success":true,"data":{"contextUsage":{"tokens":32000,"contextWindow":200000,"percent":16}}}`, statsID),
	)
	state := process.State()
	if state == nil || state.Model == nil || *state.Model != "anthropic/claude-x" {
		t.Fatalf("state after refresh = %+v", state)
	}
	if state.ContextUsage == nil || state.ContextUsage.Tokens != 32000 {
		t.Fatalf("context usage after refresh = %+v", state.ContextUsage)
	}
}

func TestCompactFailureReturnsError(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startCompact(t, process, "")
	request := waitOutboundFrame(t, collector, "compact")
	id, _ := request["id"].(string)
	feed(t, process, fmt.Sprintf(
		`{"id":%q,"type":"response","command":"compact","success":false,"error":{"message":"quota exceeded"}}`,
		id,
	))
	err := awaitCompact(t, done)
	if err == nil || !strings.Contains(err.Error(), "quota exceeded") {
		t.Fatalf("compact error = %v, want quota exceeded", err)
	}
	for _, frame := range collector.frames(t) {
		if frame["type"] == "get_state" || frame["type"] == "get_session_stats" {
			t.Fatalf("failed compaction must not refresh state: %v", frame)
		}
	}
}

func TestCapabilitiesAdvertiseCompaction(t *testing.T) {
	if !New(Config{}).Capabilities().Compaction {
		t.Fatal("compaction capability must be true")
	}
}
