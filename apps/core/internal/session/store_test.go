package session

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestStorePersistsNativeSessionFile(t *testing.T) {
	stateDir := t.TempDir()
	store, err := newStore(stateDir)
	if err != nil {
		t.Fatalf("newStore: %v", err)
	}
	native := filepath.Join(stateDir, "pi", "session.jsonl")
	record := protocol.Session{Id: "s-test", NativeSessionFile: &native}
	if err := store.save(record); err != nil {
		t.Fatalf("save: %v", err)
	}
	records, err := store.load()
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	if len(records) != 1 || records[0].NativeSessionFile == nil || *records[0].NativeSessionFile != native {
		t.Fatalf("native path was not persisted: %+v", records)
	}
}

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
