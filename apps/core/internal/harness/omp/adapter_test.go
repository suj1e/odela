package omp

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestResumeSettleDedupe(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-resume.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	ctx := context.Background()
	_ = waitOutbound(t, outbound)
	_ = waitOutbound(t, outbound)
	_ = waitOutbound(t, outbound)
	_ = waitOutbound(t, outbound)

	cursor := 1
	cursor = feedUntil(t, input, lines, cursor, func(frame map[string]interface{}) bool {
		return frame["type"] == "response" && frame["command"] == "get_state"
	})
	waitFor(t, func() bool {
		state := process.State()
		return state != nil && state.Model != nil
	})

	if err := process.Send(ctx, commandPrompt("r-prompt-resume", "s-test", "Reply with exactly: resumed")); err != nil {
		t.Fatalf("send prompt: %v", err)
	}
	if sent := waitOutbound(t, outbound); sent["type"] != "prompt" {
		t.Fatalf("prompt frame = %v", sent)
	}
	cursor = feedUntil(t, input, lines, cursor, func(frame map[string]interface{}) bool {
		return frame["type"] == "session_settled"
	})
	events := drainUntil(t, process.Events(), func(event protocol.Event) bool {
		return eventType(t, event) == string(protocol.EventTypeSessionSettled)
	})
	if got := len(byType(t, events, "turn.started")); got != 1 {
		t.Fatalf("turn.started count = %d, want 1", got)
	}
	if got := len(byType(t, events, "message.completed")); got != 2 {
		t.Fatalf("message.completed count = %d, want 2", got)
	}
	if got := len(byType(t, events, "message.delta")); got != 1 {
		t.Fatalf("message.delta count = %d, want 1", got)
	}

	// Replay prompt_result and session_settled again: both must be deduped.
	var promptResult, sessionSettled []byte
	for _, line := range lines {
		var frame map[string]interface{}
		if err := json.Unmarshal(line.Frame, &frame); err != nil {
			t.Fatalf("decode frame: %v", err)
		}
		switch frame["type"] {
		case "prompt_result":
			promptResult = line.Frame
		case "session_settled":
			sessionSettled = line.Frame
		}
	}
	if promptResult == nil || sessionSettled == nil {
		t.Fatal("fixture is missing prompt_result or session_settled")
	}
	for range 3 {
		if _, err := input.Write(append(promptResult, '\n')); err != nil {
			t.Fatalf("replay prompt_result: %v", err)
		}
		if _, err := input.Write(append(sessionSettled, '\n')); err != nil {
			t.Fatalf("replay session_settled: %v", err)
		}
	}
	select {
	case event := <-process.Events():
		t.Fatalf("duplicate settle produced event %q", eventType(t, event))
	case <-time.After(200 * time.Millisecond):
	}
}

func TestArgsIncludeResumeAndFlags(t *testing.T) {
	adapter := New(Config{
		Binary:        "omp-test",
		SessionDir:    "/tmp/sessions",
		ApprovalMode:  "always-ask",
		ThinkingLevel: "low",
		Args:          []string{"--no-extensions"},
	})
	sessionFile := filepath.Join(t.TempDir(), "session.jsonl")
	if err := os.WriteFile(sessionFile, []byte("{}\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	args := adapter.args(harness.SpawnInput{
		Cwd:          "/tmp/work",
		SessionFile:  sessionFile,
		Model:        "example-model",
		ApprovalMode: "yolo",
	})
	required := map[string]string{
		"--mode":          "rpc-ui",
		"--cwd":           "/tmp/work",
		"--session-dir":   "/tmp/sessions",
		"--approval-mode": "yolo",
		"--thinking":      "low",
		"--model":         "example-model",
		"--resume":        sessionFile,
		"--no-extensions": "",
	}
	present := map[string]bool{}
	for index := range args {
		flag := args[index]
		want, ok := required[flag]
		if !ok {
			continue
		}
		present[flag] = true
		if want != "" && (index+1 >= len(args) || args[index+1] != want) {
			t.Fatalf("%s value = %v, want %q", flag, args[index+1:], want)
		}
	}
	for flag := range required {
		if !present[flag] {
			t.Fatalf("args %v missing %s", args, flag)
		}
	}
	if adapter.ID() != protocol.HarnessIdOmp {
		t.Fatalf("id = %q", adapter.ID())
	}
	capabilities := adapter.Capabilities()
	if !capabilities.Resume || !capabilities.Subagents || !capabilities.HostTools {
		t.Fatalf("capabilities = %+v", capabilities)
	}
	if !capabilities.SessionTree || !capabilities.Branch || !capabilities.Fork {
		t.Fatalf("session tree capabilities = %+v", capabilities)
	}
	if !capabilities.SupportsUI(protocol.UiMethodAsk) || !capabilities.SupportsUI(protocol.UiMethodForm) {
		t.Fatalf("capabilities UI = %v", capabilities.UI)
	}
}

func TestReadTranscriptUsesNativeEntryIDs(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-page.jsonl")
	var entries []json.RawMessage
	for _, line := range lines {
		var frame map[string]interface{}
		if err := json.Unmarshal(line.Frame, &frame); err != nil {
			t.Fatalf("decode page frame: %v", err)
		}
		if frame["command"] != "get_entries" {
			continue
		}
		var response struct {
			Data struct {
				Entries []json.RawMessage `json:"entries"`
			} `json:"data"`
		}
		if err := json.Unmarshal(line.Frame, &response); err != nil {
			t.Fatalf("decode entries: %v", err)
		}
		entries = response.Data.Entries
	}
	if len(entries) == 0 {
		t.Fatal("page fixture has no entries")
	}
	var native []byte
	for _, entry := range entries {
		native = append(native, entry...)
		native = append(native, '\n')
	}
	path := filepath.Join(t.TempDir(), "session.jsonl")
	if err := os.WriteFile(path, native, 0o600); err != nil {
		t.Fatalf("write native session: %v", err)
	}
	adapter := New(Config{})
	messages, err := adapter.ReadTranscript(context.Background(), protocol.Session{
		Id:                "s-test",
		NativeSessionFile: &path,
	})
	if err != nil {
		t.Fatalf("read transcript: %v", err)
	}
	if len(messages) != 9 {
		t.Fatalf("messages = %d, want 9", len(messages))
	}
	if messages[0].Role != protocol.MessageRoleUser || messages[0].Id == "" {
		t.Fatalf("first message = %+v", messages[0])
	}
	withUsage := 0
	for _, message := range messages {
		if message.Role == protocol.MessageRoleAssistant && message.Usage != nil {
			withUsage++
		}
	}
	if withUsage == 0 {
		t.Fatal("no assistant message carried usage")
	}
}
