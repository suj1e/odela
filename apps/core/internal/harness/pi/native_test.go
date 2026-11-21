package pi

import (
	"context"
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
