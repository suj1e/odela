package pi

import (
	"bufio"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

type fixtureLine struct {
	Dir   string          `json:"dir"`
	Frame json.RawMessage `json:"frame"`
}

func readFixture(t *testing.T, name string) []fixtureLine {
	t.Helper()
	file, err := os.Open(filepath.Join("testdata", name))
	if err != nil {
		t.Fatalf("open fixture: %v", err)
	}
	defer file.Close()

	var lines []fixtureLine
	scanner := bufio.NewScanner(file)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		var entry fixtureLine
		if err := json.Unmarshal([]byte(line), &entry); err != nil {
			t.Fatalf("decode fixture line %q: %v", line, err)
		}
		if entry.Dir == "" {
			continue // _meta
		}
		lines = append(lines, entry)
	}
	if err := scanner.Err(); err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	return lines
}

// replayFixture feeds every pi->host frame through the real process loop over
// an in-memory pipe and returns the normalized events.

func replayFixture(t *testing.T, name string) []protocol.Event {
	t.Helper()
	lines := readFixture(t, name)
	piFrames := make([][]byte, 0, len(lines))
	for _, line := range lines {
		if line.Dir == "pi->host" {
			piFrames = append(piFrames, line.Frame)
		}
	}

	stdoutRead, stdoutWrite := io.Pipe()
	process := newProcess("session-test", stdoutRead, nopWriteCloser{}, nil)
	// Suppress the crash error that EOF would otherwise emit at fixture end.
	process.closed.Store(true)
	process.start()

	go func() {
		for _, frame := range piFrames {
			if _, err := stdoutWrite.Write(append(frame, '\n')); err != nil {
				return
			}
		}
		_ = stdoutWrite.Close()
	}()

	var events []protocol.Event
	for event := range process.Events() {
		events = append(events, event)
	}
	return events
}

func TestReplayPi110SessionFixture(t *testing.T) {
	events := replayFixture(t, "pi-1.10.0-rpc-turn.jsonl")
	var assistantText string
	var sawTurn bool
	var sawSettled bool
	for _, event := range events {
		typ, err := event.Discriminator()
		if err != nil {
			t.Fatal(err)
		}
		switch typ {
		case "turn.started":
			sawTurn = true
		case "message.completed":
			message, err := event.AsEventMessageCompleted()
			if err != nil {
				t.Fatal(err)
			}
			if message.Message.Role == "assistant" {
				for _, part := range message.Message.Parts {
					if part.Type == "text" && part.Text != nil {
						assistantText += *part.Text
					}
				}
			}
		case "session.settled":
			sawSettled = true
		}
	}
	if !sawTurn || !sawSettled {
		t.Fatalf("turn=%v settled=%v events=%d", sawTurn, sawSettled, len(events))
	}
	if assistantText != "OK" {
		t.Fatalf("assistant text = %q, want OK", assistantText)
	}
}

func TestReplayFixtureTurn(t *testing.T) {
	events := replayFixture(t, "pi-1.6.0-rpc-turn.jsonl")

	var types []string
	var userText, assistantText string
	var assistantID, deltaID string
	var assistantUsage *protocol.Usage
	var turnStarted, messageCompleted, deltas int
	for _, event := range events {
		typ, err := event.Discriminator()
		if err != nil {
			t.Fatalf("event discriminator: %v", err)
		}
		types = append(types, typ)
		switch typ {
		case string(protocol.EventTypeTurnStarted):
			turnStarted++
		case string(protocol.EventTypeSessionSettled):
			settled, err := event.AsEventSessionSettled()
			if err != nil {
				t.Fatal(err)
			}
			if settled.Reason != protocol.SettleReasonIdle {
				t.Fatalf("session.settled reason = %q, want idle", settled.Reason)
			}
		case string(protocol.EventTypeTurnSettled):
			settled, err := event.AsEventTurnSettled()
			if err != nil {
				t.Fatal(err)
			}
			if settled.Status != protocol.TurnStatusCompleted {
				t.Fatalf("turn.settled status = %q, want completed", settled.Status)
			}
			if settled.Error != nil {
				t.Fatalf("turn.settled error = %+v, want nil", settled.Error)
			}
		case string(protocol.EventTypeMessageCompleted):
			completed, err := event.AsEventMessageCompleted()
			if err != nil {
				t.Fatal(err)
			}
			messageCompleted++
			switch completed.Message.Role {
			case protocol.MessageRoleSystem:
				t.Fatalf("system message leaked into transcript: %+v", completed.Message)
			case protocol.MessageRoleUser:
				userText = partText(completed.Message)
			case protocol.MessageRoleAssistant:
				assistantID = completed.Message.Id
				assistantText = partText(completed.Message)
				assistantUsage = completed.Message.Usage
			}
		case string(protocol.EventTypeMessageDelta):
			delta, err := event.AsEventMessageDelta()
			if err != nil {
				t.Fatal(err)
			}
			deltas++
			if delta.MessageId == "" {
				t.Fatal("message.delta without messageId")
			}
			deltaID = delta.MessageId
			if delta.TurnId == "" {
				t.Fatal("message.delta without turnId")
			}
		case string(protocol.EventTypeError):
			t.Fatalf("unexpected error event: %s", string(eventMustJSON(t, event)))
		default:
			t.Fatalf("unexpected event type %q", typ)
		}
	}

	if turnStarted != 1 {
		t.Fatalf("turn.started count = %d, want 1 (%v)", turnStarted, types)
	}
	if messageCompleted != 2 {
		t.Fatalf("message.completed count = %d, want 2 (%v)", messageCompleted, types)
	}
	if deltas != 4 {
		t.Fatalf("message.delta count = %d, want 4 (3 thinking + 1 text)", deltas)
	}
	if userText != "Reply with exactly: pi-ok" {
		t.Fatalf("user text = %q", userText)
	}
	if assistantText != "pi-ok" {
		t.Fatalf("assistant text = %q", assistantText)
	}
	if assistantID == "" || deltaID != assistantID {
		t.Fatalf("streamed id %q != completed id %q", deltaID, assistantID)
	}
	if assistantUsage == nil {
		t.Fatal("assistant usage missing")
	}
	if assistantUsage.ReasoningTokens == nil || *assistantUsage.ReasoningTokens != 24 {
		t.Fatalf("reasoningTokens = %v, want 24", assistantUsage.ReasoningTokens)
	}
	if assistantUsage.InputTokens == nil || *assistantUsage.InputTokens != 351 {
		t.Fatalf("inputTokens = %v, want 351", assistantUsage.InputTokens)
	}
	if assistantUsage.TotalTokens == nil || *assistantUsage.TotalTokens != 507 {
		t.Fatalf("totalTokens = %v, want 507", assistantUsage.TotalTokens)
	}
	if assistantUsage.CacheReadTokens == nil || *assistantUsage.CacheReadTokens != 128 {
		t.Fatalf("cacheReadTokens = %v, want 128", assistantUsage.CacheReadTokens)
	}

	// Raw Pi frame fragments must never appear in the normalized stream.
	for _, event := range events {
		payload := string(eventMustJSON(t, event))
		for _, forbidden := range []string{"assistantMessageEvent", "disposition", "willRetry", "sections", "agent_settled"} {
			if strings.Contains(payload, forbidden) {
				t.Fatalf("raw Pi fragment %q leaked in %s", forbidden, payload)
			}
		}
	}
}

func TestSystemFramesFiltered(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	feed(t, process,
		`{"type":"turn_start"}`,
		`{"type":"message_start","message":{"role":"system","content":"<system prompt>","timestamp":1}}`,
		`{"type":"message_end","message":{"role":"system","content":"<system prompt>","sections":{"docs":["<private-path>"]},"timestamp":1}}`,
		`{"type":"agent_end","messages":[{"role":"system","content":"<system prompt>","sections":{"docs":[]},"timestamp":1}],"willRetry":false}`,
	)
	events := drain(process)
	for _, event := range events {
		typ, err := event.Discriminator()
		if err != nil {
			t.Fatal(err)
		}
		if typ != string(protocol.EventTypeTurnStarted) {
			t.Fatalf("system frame produced %q event", typ)
		}
	}
	if len(process.transcript) != 0 {
		t.Fatalf("system message entered transcript: %+v", process.transcript)
	}
}
