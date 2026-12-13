package pi

import (
	"context"
	"github.com/suj1e/odela/apps/core/internal/protocol"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestReadTranscriptUsesStableSynthesizedIDs(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "session.jsonl")
	lines := strings.Join([]string{
		`{"type":"session","id":"session-1"}`,
		`{"type":"message","message":{"role":"system","content":"<system prompt>","timestamp":1000}}`,
		`{"type":"message","message":{"role":"user","content":[{"type":"text","text":"hi"}],"timestamp":1000}}`,
		`{"role":"assistant","content":[{"type":"text","text":"hello"}],"timestamp":2000}`,
	}, "\n") + "\n"
	if err := os.WriteFile(path, []byte(lines), 0o600); err != nil {
		t.Fatal(err)
	}
	messages, err := readTranscript(context.Background(), path, "session-1")
	if err != nil {
		t.Fatalf("read transcript: %v", err)
	}
	if len(messages) != 2 {
		t.Fatalf("messages = %d, want 2: %+v", len(messages), messages)
	}
	if messages[0].Id != "pi-user-1000" {
		t.Fatalf("user id = %q, want pi-user-1000", messages[0].Id)
	}
	if messages[1].Id != "pi-assistant-2000" {
		t.Fatalf("assistant id = %q, want pi-assistant-2000", messages[1].Id)
	}
}

func TestReadTranscriptMissingNativeFileIsExplicit(t *testing.T) {
	adapter := New(Config{})
	path := filepath.Join(t.TempDir(), "missing.jsonl")
	_, err := adapter.ReadTranscript(context.Background(), protocol.Session{
		Id:                "s-missing",
		NativeSessionFile: &path,
	})
	if err == nil {
		t.Fatal("missing native session file returned no error")
	}
}

func TestReadHistoryRebuildsToolCardsAndImages(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "session.jsonl")
	lines := strings.Join([]string{
		`{"type":"session","id":"session-1"}`,
		`{"type":"message","message":{"role":"assistant","content":[{"type":"toolCall","id":"call-1","name":"read","arguments":{"path":"a.png"}},{"type":"text","text":"Reading it"}],"timestamp":2000}}`,
		`{"type":"message","message":{"role":"toolResult","toolCallId":"call-1","toolName":"read","content":[{"type":"text","text":"Read image file [image/png]"},{"type":"image","data":"` + piTestPNG + `","mimeType":"image/png"}],"isError":false,"durationMs":12,"timestamp":2100}}`,
	}, "\n") + "\n"
	if err := os.WriteFile(path, []byte(lines), 0o600); err != nil {
		t.Fatal(err)
	}
	messages, tools, _, err := readHistory(context.Background(), path, "session-1")
	if err != nil {
		t.Fatalf("read history: %v", err)
	}
	if len(messages) != 2 {
		t.Fatalf("messages = %d, want 2", len(messages))
	}
	if len(tools) != 1 {
		t.Fatalf("tools = %d, want 1: %+v", len(tools), tools)
	}
	tool := tools[0]
	if tool.Id != "call-1" || tool.Name != "read" || tool.Status != protocol.ToolStatusCompleted {
		t.Fatalf("tool = %+v", tool)
	}
	if tool.Input == nil || (*tool.Input)["path"] != "a.png" {
		t.Fatalf("input = %#v", tool.Input)
	}
	if tool.Images == nil || len(*tool.Images) != 1 || (*tool.Images)[0].Data != piTestPNG {
		t.Fatalf("images = %#v", tool.Images)
	}
	if tool.Result == nil {
		t.Fatal("result missing")
	}
	content, ok := (*tool.Result)["content"].([]interface{})
	if !ok || len(content) != 1 {
		t.Fatalf("result content = %#v", (*tool.Result)["content"])
	}
	if tool.StartedAt.IsZero() || tool.CompletedAt == nil || tool.CompletedAt.IsZero() {
		t.Fatalf("timestamps = %v / %v", tool.StartedAt, tool.CompletedAt)
	}
	for _, part := range messages[1].Parts {
		if part.Type == protocol.MessagePartTypeImage {
			t.Fatal("tool transcript message still carries an image part")
		}
	}
}

func TestReadHistoryRestoresBashExecution(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "session.jsonl")
	lines := strings.Join([]string{
		`{"type":"message","message":{"role":"assistant","content":"hi","timestamp":1000}}`,
		`{"type":"message","message":{"role":"bashExecution","command":"printf hello","output":"hello","exitCode":0,"cancelled":false,"truncated":false,"excludeFromContext":true,"timestamp":2000}}`,
	}, "\n") + "\n"
	if err := os.WriteFile(path, []byte(lines), 0o600); err != nil {
		t.Fatal(err)
	}
	_, _, shells, err := readHistory(context.Background(), path, "session-1")
	if err != nil {
		t.Fatalf("read history: %v", err)
	}
	if len(shells) != 1 {
		t.Fatalf("shells = %#v", shells)
	}
	shell := shells[0]
	if shell.Command != "printf hello" || shell.Output != "hello" || shell.ExitCode == nil || *shell.ExitCode != 0 {
		t.Fatalf("shell = %+v", shell)
	}
	if !shell.ExcludeFromContext || shell.Cancelled || shell.Truncated {
		t.Fatalf("shell flags = %+v", shell)
	}
}
