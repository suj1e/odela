package session_test

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/session/testharness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestManagerRestartResumesTestNativeFile(t *testing.T) {
	stateDir := t.TempDir()
	cwd := t.TempDir()

	first := newManager(t, stateDir)
	record := openTestSession(t, first, cwd)
	if record.NativeSessionFile == nil {
		t.Fatal("test session has no native session file")
	}
	events, cancel, err := first.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	prompt(t, first, record.Id, "prompt-1")
	drainTurn(t, first, record.Id, events)
	cancel()
	before, _ := first.Snapshot(record.Id)
	if err := first.Close(); err != nil {
		t.Fatalf("close first manager: %v", err)
	}

	second := newManager(t, stateDir)
	listed := second.List(nil)
	if len(listed) != 1 || listed[0].Id != record.Id {
		t.Fatalf("restarted manager sessions = %+v, want %s", listed, record.Id)
	}
	native := *record.NativeSessionFile
	resumed, err := second.Open(context.Background(), protocol.CommandSessionOpen{
		Id:              "resume-1",
		ProtocolVersion: protocol.V1,
		HarnessId:       testharness.ID,
		Cwd:             cwd,
		SessionFile:     &native,
	})
	if err != nil {
		t.Fatalf("resume: %v", err)
	}
	if resumed.Id != record.Id {
		t.Fatalf("resumed id = %s, want %s", resumed.Id, record.Id)
	}
	snapshot, _ := second.Snapshot(record.Id)
	if len(snapshot.Messages) != 1 {
		t.Fatalf("resumed messages = %d, want 1", len(snapshot.Messages))
	}
	if snapshot.Seq != before.Seq {
		t.Fatalf("resumed seq = %d, want %d", snapshot.Seq, before.Seq)
	}

	events2, cancel2, err := second.Subscribe(record.Id, snapshot.Seq)
	if err != nil {
		t.Fatalf("subscribe resumed: %v", err)
	}
	defer cancel2()
	prompt(t, second, record.Id, "prompt-2")
	secondTurn := drainTurn(t, second, record.Id, events2)
	if got := eventSeq(t, secondTurn[0]); got != snapshot.Seq+1 {
		t.Fatalf("first resumed event seq = %d, want %d", got, snapshot.Seq+1)
	}
	after, _ := second.Snapshot(record.Id)
	if len(after.Messages) != 2 {
		t.Fatalf("messages after resume = %d, want 2", len(after.Messages))
	}
	if after.Session.LastSeq != after.Seq {
		t.Fatalf("lastSeq = %d, seq = %d", after.Session.LastSeq, after.Seq)
	}
}

func TestRestartSnapshotFromTranscriptCache(t *testing.T) {
	stateDir := t.TempDir()
	first := newManager(t, stateDir)
	record := openTestSession(t, first, t.TempDir())

	events, cancel, err := first.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	prompt(t, first, record.Id, "prompt-1")
	drainTurn(t, first, record.Id, events)
	cancel()
	before, ok := first.Snapshot(record.Id)
	if !ok {
		t.Fatal("snapshot missing before restart")
	}
	if err := first.Close(); err != nil {
		t.Fatalf("close first manager: %v", err)
	}

	// The cache, not the native file, must make the restarted snapshot whole.
	if record.NativeSessionFile != nil {
		if err := os.Remove(*record.NativeSessionFile); err != nil && !os.IsNotExist(err) {
			t.Fatalf("remove native session file: %v", err)
		}
	}

	second := newManager(t, stateDir)
	after, ok := second.Snapshot(record.Id)
	if !ok {
		t.Fatal("snapshot missing after restart")
	}
	if after.Session.Status != protocol.SessionStatusDone || after.Session.Connected {
		t.Fatalf("restored status = %q connected=%v, want done and disconnected", after.Session.Status, after.Session.Connected)
	}
	if len(after.Messages) != len(before.Messages) || len(after.Messages) == 0 {
		t.Fatalf("restored messages = %d, want %d", len(after.Messages), len(before.Messages))
	}
	if len(after.Tools) != len(before.Tools) || len(after.Tools) == 0 {
		t.Fatalf("restored tools = %d, want %d", len(after.Tools), len(before.Tools))
	}
	if after.Seq != before.Seq || after.Session.LastSeq != after.Seq {
		t.Fatalf("restored seq = %d / lastSeq %d, want %d", after.Seq, after.Session.LastSeq, before.Seq)
	}
	if len(after.UiRequests) != 0 {
		t.Fatalf("restored pending UI = %d, want 0", len(after.UiRequests))
	}

	path := filepath.Join(stateDir, "transcripts", record.Id+".json")
	info, err := os.Stat(path)
	if err != nil {
		t.Fatalf("stat transcript: %v", err)
	}
	if runtime.GOOS != "windows" {
		if mode := info.Mode().Perm(); mode != 0o600 {
			t.Fatalf("transcript mode = %o, want 600", mode)
		}
	}
}

func TestRestartDropsPendingApprovals(t *testing.T) {
	stateDir := t.TempDir()
	first := newManager(t, stateDir)
	record := openTestSession(t, first, t.TempDir())

	prompt(t, first, record.Id, "prompt-1")
	waitFor(t, func() bool {
		snapshot, ok := first.Snapshot(record.Id)
		return ok && len(snapshot.UiRequests) > 0
	})
	if err := first.Close(); err != nil {
		t.Fatalf("close first manager: %v", err)
	}

	second := newManager(t, stateDir)
	after, ok := second.Snapshot(record.Id)
	if !ok {
		t.Fatal("snapshot missing after restart")
	}
	if len(after.UiRequests) != 0 {
		t.Fatalf("restored pending UI = %d, want 0", len(after.UiRequests))
	}
}

func TestRestartCancelsRunningTools(t *testing.T) {
	stateDir := t.TempDir()
	first := newManager(t, stateDir)
	record := openTestSession(t, first, t.TempDir())
	if err := first.Close(); err != nil {
		t.Fatalf("close first manager: %v", err)
	}

	path := filepath.Join(stateDir, "transcripts", record.Id+".json")
	cache := transcriptCacheFile{
		Tools: []protocol.Tool{{
			Id:        "tool-running",
			SessionId: record.Id,
			Name:      "ask",
			Status:    protocol.ToolStatusRunning,
		}},
	}
	payload, err := json.Marshal(cache)
	if err != nil {
		t.Fatalf("encode cache: %v", err)
	}
	if err := os.WriteFile(path, payload, 0o600); err != nil {
		t.Fatalf("write cache: %v", err)
	}

	second := newManager(t, stateDir)
	snapshot, ok := second.Snapshot(record.Id)
	if !ok {
		t.Fatal("snapshot missing after restart")
	}
	if len(snapshot.Tools) != 1 {
		t.Fatalf("restored tools = %d, want 1", len(snapshot.Tools))
	}
	if snapshot.Tools[0].Status != protocol.ToolStatusCancelled {
		t.Fatalf("restored tool status = %q, want cancelled", snapshot.Tools[0].Status)
	}
	if snapshot.Tools[0].CompletedAt == nil {
		t.Fatal("restored cancelled tool has no completedAt")
	}
}

type transcriptCacheFile struct {
	Tools   []protocol.Tool `json:"tools"`
	LastSeq int             `json:"lastSeq"`
}
