package session_test

import (
	"context"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
	"github.com/suj1e/odela/apps/core/internal/session"
)

func TestTestHarnessTurnEventOrder(t *testing.T) {
	manager := newManager(t, t.TempDir())
	record := openTestSession(t, manager, t.TempDir())

	events, cancel, err := manager.Subscribe(record.Id, record.LastSeq)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	defer cancel()

	prompt(t, manager, record.Id, "prompt-1")
	collected := drainTurn(t, manager, record.Id, events)

	want := []string{
		"turn.started",
		"message.delta",
		"message.delta",
		"message.completed",
		"tool.started",
		"tool.updated",
		"tool.completed",
		"ui.requested",
		"ui.resolved",
		"turn.settled",
		"session.settled",
	}
	got := typesOf(t, collected)
	if len(got) != len(want) {
		t.Fatalf("event count = %d (%v), want %d", len(got), got, len(want))
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("event %d = %q, want %q (all: %v)", i, got[i], want[i], got)
		}
	}
	for i := 1; i < len(collected); i++ {
		if prev, next := eventSeq(t, collected[i-1]), eventSeq(t, collected[i]); next != prev+1 {
			t.Fatalf("seq not monotonic at %d: %d -> %d", i, prev, next)
		}
	}
}

func TestAbortSettlesTurnAndSession(t *testing.T) {
	manager := newManager(t, t.TempDir())
	record := openTestSession(t, manager, t.TempDir())

	events, cancel, err := manager.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	defer cancel()

	prompt(t, manager, record.Id, "prompt-1")
	for {
		select {
		case event := <-events:
			if eventType(t, event) == string(protocol.EventTypeUiRequested) {
				if err := manager.Abort(context.Background(), protocol.CommandAbort{
					Id:              "abort-1",
					ProtocolVersion: protocol.V1,
					SessionId:       record.Id,
				}); err != nil {
					t.Fatalf("abort: %v", err)
				}
				goto awaitSettle
			}
		case <-time.After(waitTimeout):
			t.Fatal("timed out waiting for ui.requested")
		}
	}

awaitSettle:
	rest := drainUntilSettled(t, manager, record.Id, events)
	last := rest[len(rest)-1]
	turnSettled, err := rest[len(rest)-2].AsEventTurnSettled()
	if err != nil {
		t.Fatalf("decode turn.settled: %v", err)
	}
	if turnSettled.Status != protocol.TurnStatusAborted {
		t.Fatalf("turn status = %q, want aborted", turnSettled.Status)
	}
	if got := eventType(t, last); got != string(protocol.EventTypeSessionSettled) {
		t.Fatalf("last event = %q, want session.settled", got)
	}
}

func drainUntilSettled(t *testing.T, manager *session.Manager, sessionID string, events <-chan protocol.Event) []protocol.Event {
	t.Helper()
	collected := make([]protocol.Event, 0, 4)
	deadline := time.After(waitTimeout)
	for {
		select {
		case event, ok := <-events:
			if !ok {
				t.Fatal("event stream closed")
			}
			collected = append(collected, event)
			if eventType(t, event) == string(protocol.EventTypeSessionSettled) {
				return collected
			}
		case <-deadline:
			t.Fatalf("timed out waiting for settle; got %v", typesOf(t, collected))
		}
	}
}

func TestDoneBecomesIdleAfterSeen(t *testing.T) {
	manager := newManager(t, t.TempDir())
	record := openTestSession(t, manager, t.TempDir())

	events, cancel, err := manager.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	defer cancel()

	prompt(t, manager, record.Id, "prompt-seen")
	drainTurn(t, manager, record.Id, events)
	assertStatus(t, manager, record.Id, protocol.SessionStatusDone)

	done, _ := manager.Snapshot(record.Id)
	if done.Session.CompletionSeq != 1 || done.Session.SeenSeq != 0 {
		t.Fatalf("completionSeq/seenSeq = %d/%d, want 1/0", done.Session.CompletionSeq, done.Session.SeenSeq)
	}
	// A stale acknowledgement must not clear the new completion.
	if err := manager.MarkSeen(record.Id, 0); err != nil {
		t.Fatalf("stale mark seen: %v", err)
	}
	assertStatus(t, manager, record.Id, protocol.SessionStatusDone)

	if err := manager.MarkSeen(record.Id, done.Session.CompletionSeq); err != nil {
		t.Fatalf("mark seen: %v", err)
	}
	assertStatus(t, manager, record.Id, protocol.SessionStatusIdle)
	seen, _ := manager.Snapshot(record.Id)
	if seen.Session.SeenSeq != 1 || seen.Session.Error != nil {
		t.Fatalf("seenSeq/error = %d/%v, want 1/nil", seen.Session.SeenSeq, seen.Session.Error)
	}
	if err := manager.MarkSeen(record.Id, done.Session.CompletionSeq); err != nil {
		t.Fatalf("second mark seen: %v", err)
	}
	assertStatus(t, manager, record.Id, protocol.SessionStatusIdle)
}

func TestUiRequestBlocksSessionUntilAnswered(t *testing.T) {
	manager := newManager(t, t.TempDir())
	record := openTestSession(t, manager, t.TempDir())

	events, cancel, err := manager.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	defer cancel()

	prompt(t, manager, record.Id, "prompt-blocked")
	for {
		select {
		case event := <-events:
			if eventType(t, event) != string(protocol.EventTypeUiRequested) {
				continue
			}
			requested, err := event.AsEventUiRequested()
			if err != nil {
				t.Fatalf("decode ui.requested: %v", err)
			}
			assertStatus(t, manager, record.Id, protocol.SessionStatusBlocked)
			respond(t, manager, record.Id, requested.Request.Id, "ok")
			drainUntilSettled(t, manager, record.Id, events)
			assertStatus(t, manager, record.Id, protocol.SessionStatusDone)
			return
		case <-time.After(waitTimeout):
			t.Fatal("timed out waiting for ui.requested")
		}
	}
}
