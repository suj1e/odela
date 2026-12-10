package session_test

import (
	"context"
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

