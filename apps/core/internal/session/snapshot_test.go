package session_test

import (
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestSnapshotAfterDisconnectHasAllEvents(t *testing.T) {
	manager := newManager(t, t.TempDir())
	record := openTestSession(t, manager, t.TempDir())

	events, cancel, err := manager.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	prompt(t, manager, record.Id, "prompt-1")
	first := drainTurn(t, manager, record.Id, events)
	cancel() // client disconnects

	afterFirst, ok := manager.Snapshot(record.Id)
	if !ok {
		t.Fatal("snapshot missing after first turn")
	}
	if afterFirst.Seq != eventSeq(t, first[len(first)-1]) {
		t.Fatalf("snapshot seq = %d, last event seq = %d", afterFirst.Seq, eventSeq(t, first[len(first)-1]))
	}
	if afterFirst.Session.LastSeq != afterFirst.Seq {
		t.Fatalf("record lastSeq = %d, snapshot seq = %d", afterFirst.Session.LastSeq, afterFirst.Seq)
	}

	// Second turn runs with no subscriber.
	prompt(t, manager, record.Id, "prompt-2")
	waitFor(t, func() bool {
		snapshot, ok := manager.Snapshot(record.Id)
		return ok && len(snapshot.UiRequests) > 0
	})
	pending, _ := manager.Snapshot(record.Id)
	respond(t, manager, record.Id, pending.UiRequests[0].Id, "response-2")
	waitFor(t, func() bool {
		snapshot, ok := manager.Snapshot(record.Id)
		return ok && snapshot.Session.Status == protocol.SessionStatusDone && len(snapshot.Messages) == 2
	})

	snapshot, ok := manager.Snapshot(record.Id)
	if !ok {
		t.Fatal("snapshot missing after second turn")
	}
	if snapshot.Seq <= afterFirst.Seq {
		t.Fatalf("snapshot seq did not advance: %d -> %d", afterFirst.Seq, snapshot.Seq)
	}
	if snapshot.Session.LastSeq != snapshot.Seq {
		t.Fatalf("lastSeq = %d, snapshot seq = %d", snapshot.Session.LastSeq, snapshot.Seq)
	}
	if len(snapshot.Messages) != 2 {
		t.Fatalf("messages = %d, want 2", len(snapshot.Messages))
	}
	if len(snapshot.Tools) != 2 {
		t.Fatalf("tools = %d, want 2 (one per turn)", len(snapshot.Tools))
	}
	if len(snapshot.UiRequests) != 0 {
		t.Fatalf("pending UI requests = %d, want 0", len(snapshot.UiRequests))
	}

	// Reconnect replays the missed turn in seq order.
	replayed, stop, err := manager.Subscribe(record.Id, afterFirst.Seq)
	if err != nil {
		t.Fatalf("resubscribe: %v", err)
	}
	defer stop()
	second := drainTurn(t, manager, record.Id, replayed)
	if got := eventSeq(t, second[0]); got != afterFirst.Seq+1 {
		t.Fatalf("replay starts at seq %d, want %d", got, afterFirst.Seq+1)
	}
}

func waitFor(t *testing.T, condition func() bool) {
	t.Helper()
	deadline := time.Now().Add(waitTimeout)
	for time.Now().Before(deadline) {
		if condition() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("condition not met before timeout")
}
