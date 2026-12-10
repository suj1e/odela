package session

import (
	"os"
	"path/filepath"
	"testing"
)

func TestNativePathUsesJSONLAndNoTranscriptDir(t *testing.T) {
	stateDir := t.TempDir()
	store, err := newStore(stateDir)
	if err != nil {
		t.Fatalf("newStore: %v", err)
	}
	want := filepath.Join(stateDir, "native", "s-test.jsonl")
	if got := store.nativePath("s-test"); got != want {
		t.Fatalf("nativePath = %q, want %q", got, want)
	}
	if _, err := os.Stat(filepath.Join(stateDir, "transcripts")); !os.IsNotExist(err) {
		t.Fatalf("transcripts directory should not be created: %v", err)
	}
}
