package session_test

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
	"github.com/suj1e/odela/apps/core/internal/session"
)

type statusAdapter struct {
	events chan protocol.Event

	mu      sync.Mutex
	process *statusProcess
}

func (*statusAdapter) ID() protocol.HarnessId { return protocol.HarnessId("status-test") }

func (*statusAdapter) Capabilities() harness.Capabilities { return harness.Capabilities{} }

func (a *statusAdapter) Spawn(context.Context, harness.SpawnInput) (harness.Process, error) {
	process := &statusProcess{events: a.events}
	a.mu.Lock()
	a.process = process
	a.mu.Unlock()
	return process, nil
}

func (*statusAdapter) ReadTranscript(context.Context, protocol.Session) ([]protocol.Message, error) {
	return nil, nil
}

func (a *statusAdapter) closeProcess() {
	a.mu.Lock()
	process := a.process
	a.mu.Unlock()
	if process != nil {
		_ = process.Close(context.Background())
	}
}

type statusProcess struct {
	events    chan protocol.Event
	closeOnce sync.Once
}

func (p *statusProcess) Events() <-chan protocol.Event                { return p.events }
func (p *statusProcess) Send(context.Context, protocol.Command) error { return nil }
func (p *statusProcess) Close(context.Context) error {
	p.closeOnce.Do(func() { close(p.events) })
	return nil
}

func newStatusManager(t *testing.T) (*session.Manager, chan protocol.Event, *statusAdapter) {
	t.Helper()
	events := make(chan protocol.Event, 16)
	adapter := &statusAdapter{events: events}
	registry := harness.NewRegistry()
	if err := registry.Register(adapter); err != nil {
		t.Fatalf("register status adapter: %v", err)
	}
	manager, err := session.NewManager(registry, session.Options{StateDir: t.TempDir()})
	if err != nil {
		t.Fatalf("new manager: %v", err)
	}
	t.Cleanup(func() { _ = manager.Close() })
	return manager, events, adapter
}

func openStatus(t *testing.T, manager *session.Manager) protocol.Session {
	t.Helper()
	record, err := manager.Open(context.Background(), protocol.CommandSessionOpen{
		Id:              "open-status",
		ProtocolVersion: protocol.V1,
		HarnessId:       protocol.HarnessId("status-test"),
		Cwd:             t.TempDir(),
	})
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	return record
}

func sendEvent(t *testing.T, events chan<- protocol.Event, event protocol.Event) {
	t.Helper()
	select {
	case events <- event:
	case <-time.After(waitTimeout):
		t.Fatal("timed out sending event")
	}
}

func turnStarted(t *testing.T, sessionID string) protocol.Event {
	t.Helper()
	var event protocol.Event
	if err := event.FromEventTurnStarted(protocol.EventTurnStarted{
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		TurnId:          "turn-1",
		Type:            protocol.EventTypeTurnStarted,
	}); err != nil {
		t.Fatalf("encode turn.started: %v", err)
	}
	return event
}

func turnSettled(t *testing.T, sessionID string, status protocol.EventTurnSettledStatus, failure *protocol.Error) protocol.Event {
	t.Helper()
	var event protocol.Event
	if err := event.FromEventTurnSettled(protocol.EventTurnSettled{
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		TurnId:          "turn-1",
		Status:          status,
		Error:           failure,
		Type:            protocol.EventTypeTurnSettled,
	}); err != nil {
		t.Fatalf("encode turn.settled: %v", err)
	}
	return event
}

func sessionSettled(t *testing.T, sessionID string, reason protocol.EventSessionSettledReason) protocol.Event {
	t.Helper()
	var event protocol.Event
	if err := event.FromEventSessionSettled(protocol.EventSessionSettled{
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Reason:          reason,
		Type:            protocol.EventTypeSessionSettled,
	}); err != nil {
		t.Fatalf("encode session.settled: %v", err)
	}
	return event
}

func commandCompleted(t *testing.T, sessionID string) protocol.Event {
	t.Helper()
	var event protocol.Event
	if err := event.FromEventCommandCompleted(protocol.EventCommandCompleted{
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		RequestId:       "local-1",
		Status:          protocol.CommandCompletionStatusCompleted,
		Type:            protocol.EventTypeCommandCompleted,
	}); err != nil {
		t.Fatalf("encode command.completed: %v", err)
	}
	return event
}

func uiRequested(t *testing.T, sessionID, requestID string, kind protocol.UiRequestKind) protocol.Event {
	t.Helper()
	value := kind
	var event protocol.Event
	if err := event.FromEventUiRequested(protocol.EventUiRequested{
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Request: protocol.UiRequest{
			Id:        requestID,
			SessionId: sessionID,
			Title:     requestID,
			Method:    protocol.UiMethodSelect,
			Kind:      &value,
			CreatedAt: time.Now().UTC(),
		},
		Type: protocol.EventTypeUiRequested,
	}); err != nil {
		t.Fatalf("encode ui.requested: %v", err)
	}
	return event
}

func uiResolved(t *testing.T, sessionID, requestID string) protocol.Event {
	t.Helper()
	var event protocol.Event
	if err := event.FromEventUiResolved(protocol.EventUiResolved{
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		RequestId:       requestID,
		Resolution:      protocol.UiResolutionAnswered,
		Type:            protocol.EventTypeUiResolved,
	}); err != nil {
		t.Fatalf("encode ui.resolved: %v", err)
	}
	return event
}

func waitStatus(t *testing.T, manager *session.Manager, sessionID string, want protocol.SessionStatus) protocol.Session {
	t.Helper()
	deadline := time.Now().Add(waitTimeout)
	for {
		snapshot, ok := manager.Snapshot(sessionID)
		if !ok {
			t.Fatal("snapshot missing")
		}
		if snapshot.Session.Status == want {
			return snapshot.Session
		}
		if time.Now().After(deadline) {
			t.Fatalf("status = %s, want %s", snapshot.Session.Status, want)
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func TestMultipleUiRequestsKeepBlocked(t *testing.T) {
	manager, events, _ := newStatusManager(t)
	record := openStatus(t, manager)

	sendEvent(t, events, uiRequested(t, record.Id, "req-a", protocol.UiKindQuestion))
	waitStatus(t, manager, record.Id, protocol.SessionStatusBlocked)
	sendEvent(t, events, uiRequested(t, record.Id, "req-b", protocol.UiKindApproval))
	waitPending := func(want int) protocol.SessionSnapshot {
		deadline := time.Now().Add(waitTimeout)
		for {
			snapshot, _ := manager.Snapshot(record.Id)
			if len(snapshot.UiRequests) == want {
				return snapshot
			}
			if time.Now().After(deadline) {
				t.Fatalf("pending UI = %d, want %d", len(snapshot.UiRequests), want)
			}
			time.Sleep(5 * time.Millisecond)
		}
	}
	if blocked := waitPending(2); blocked.Session.Blocked == nil {
		t.Fatal("blocked detail missing")
	}

	sendEvent(t, events, uiResolved(t, record.Id, "req-a"))
	snapshot := waitPending(1)
	if snapshot.Session.Status != protocol.SessionStatusBlocked {
		t.Fatalf("status after one resolve = %s, want blocked", snapshot.Session.Status)
	}
	if snapshot.Session.Blocked == nil || snapshot.Session.Blocked.Kind != protocol.SessionBlockedKindPermission {
		t.Fatalf("blocked after one resolve = %+v, want permission", snapshot.Session.Blocked)
	}

	sendEvent(t, events, uiResolved(t, record.Id, "req-b"))
	waitStatus(t, manager, record.Id, protocol.SessionStatusIdle)
}

func TestDoneStickyAgainstCommandCompleted(t *testing.T) {
	manager, events, _ := newStatusManager(t)
	record := openStatus(t, manager)

	sendEvent(t, events, turnStarted(t, record.Id))
	waitStatus(t, manager, record.Id, protocol.SessionStatusWorking)
	sendEvent(t, events, turnSettled(t, record.Id, protocol.TurnStatusCompleted, nil))
	sendEvent(t, events, sessionSettled(t, record.Id, protocol.SettleReasonIdle))
	done := waitStatus(t, manager, record.Id, protocol.SessionStatusDone)
	if done.CompletionSeq != 1 {
		t.Fatalf("completionSeq = %d, want 1", done.CompletionSeq)
	}

	sendEvent(t, events, commandCompleted(t, record.Id))
	time.Sleep(20 * time.Millisecond)
	if status := waitStatus(t, manager, record.Id, protocol.SessionStatusDone); status.CompletionSeq != 1 {
		t.Fatalf("completionSeq = %d, want 1", status.CompletionSeq)
	}
}

func TestErrorStickyAndDetailed(t *testing.T) {
	manager, events, _ := newStatusManager(t)
	record := openStatus(t, manager)

	failure := &protocol.Error{Code: protocol.ErrorCodeTimeout, Message: "model timed out", Retryable: true}
	sendEvent(t, events, turnStarted(t, record.Id))
	sendEvent(t, events, turnSettled(t, record.Id, protocol.TurnStatusFailed, failure))
	sendEvent(t, events, sessionSettled(t, record.Id, protocol.SettleReasonError))
	failed := waitStatus(t, manager, record.Id, protocol.SessionStatusError)
	if failed.CompletionSeq != 1 {
		t.Fatalf("completionSeq = %d, want 1", failed.CompletionSeq)
	}
	if failed.Error == nil || failed.Error.Code != protocol.ErrorCodeTimeout || failed.Error.Message != "model timed out" {
		t.Fatalf("error = %+v, want timeout detail", failed.Error)
	}

	sendEvent(t, events, commandCompleted(t, record.Id))
	time.Sleep(20 * time.Millisecond)
	waitStatus(t, manager, record.Id, protocol.SessionStatusError)

	if err := manager.MarkSeen(record.Id, 0); err != nil {
		t.Fatalf("stale seen: %v", err)
	}
	waitStatus(t, manager, record.Id, protocol.SessionStatusError)

	if err := manager.MarkSeen(record.Id, failed.CompletionSeq); err != nil {
		t.Fatalf("seen: %v", err)
	}
	cleared := waitStatus(t, manager, record.Id, protocol.SessionStatusIdle)
	if cleared.Error != nil || cleared.SeenSeq != 1 {
		t.Fatalf("cleared error/seenSeq = %+v/%d, want nil/1", cleared.Error, cleared.SeenSeq)
	}
}

func TestErrorSettleWithoutTurnErrorUsesGenericDetail(t *testing.T) {
	manager, events, _ := newStatusManager(t)
	record := openStatus(t, manager)

	sendEvent(t, events, sessionSettled(t, record.Id, protocol.SettleReasonError))
	failed := waitStatus(t, manager, record.Id, protocol.SessionStatusError)
	if failed.Error == nil || failed.Error.Message == "" {
		t.Fatalf("error = %+v, want a generic detail", failed.Error)
	}
	if failed.CompletionSeq != 1 {
		t.Fatalf("completionSeq = %d, want 1", failed.CompletionSeq)
	}
}

func TestDetachKeepsDoneAndIdlesWorking(t *testing.T) {
	manager, events, adapter := newStatusManager(t)
	record := openStatus(t, manager)

	sendEvent(t, events, turnStarted(t, record.Id))
	waitStatus(t, manager, record.Id, protocol.SessionStatusWorking)
	sendEvent(t, events, turnSettled(t, record.Id, protocol.TurnStatusCompleted, nil))
	sendEvent(t, events, sessionSettled(t, record.Id, protocol.SettleReasonIdle))
	waitStatus(t, manager, record.Id, protocol.SessionStatusDone)

	// Close the harness process; the pump detaches without clearing the result.
	adapter.closeProcess()
	deadline := time.Now().Add(waitTimeout)
	for {
		snapshot, ok := manager.Snapshot(record.Id)
		if !ok {
			t.Fatal("snapshot missing")
		}
		if !snapshot.Session.Connected && snapshot.Session.Status == protocol.SessionStatusDone {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("after detach: status/connected = %s/%v, want done/false", snapshot.Session.Status, snapshot.Session.Connected)
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func TestDetachIdlesWorking(t *testing.T) {
	manager, events, adapter := newStatusManager(t)
	record := openStatus(t, manager)

	sendEvent(t, events, turnStarted(t, record.Id))
	waitStatus(t, manager, record.Id, protocol.SessionStatusWorking)
	adapter.closeProcess()

	deadline := time.Now().Add(waitTimeout)
	for {
		snapshot, ok := manager.Snapshot(record.Id)
		if !ok {
			t.Fatal("snapshot missing")
		}
		if !snapshot.Session.Connected && snapshot.Session.Status == protocol.SessionStatusIdle {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("after detach: status/connected = %s/%v, want idle/false", snapshot.Session.Status, snapshot.Session.Connected)
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func TestAttachPreservesDone(t *testing.T) {
	manager := newManager(t, t.TempDir())
	record := openTestSession(t, manager, t.TempDir())

	events, cancel, err := manager.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	prompt(t, manager, record.Id, "prompt-1")
	drainTurn(t, manager, record.Id, events)
	cancel()
	waitStatus(t, manager, record.Id, protocol.SessionStatusDone)

	if err := manager.SetApproval(context.Background(), protocol.CommandSessionApproval{
		Id:              "approval-1",
		ProtocolVersion: protocol.V1,
		SessionId:       record.Id,
		Mode:            "always-ask",
	}); err != nil {
		t.Fatalf("set approval: %v", err)
	}
	snapshot, _ := manager.Snapshot(record.Id)
	if snapshot.Session.Status != protocol.SessionStatusDone || !snapshot.Session.Connected {
		t.Fatalf("status/connected = %s/%v, want done/true", snapshot.Session.Status, snapshot.Session.Connected)
	}
	if snapshot.Session.CompletionSeq != 1 {
		t.Fatalf("completionSeq = %d, want 1", snapshot.Session.CompletionSeq)
	}
}

func TestRestartStatusMapping(t *testing.T) {
	stateDir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(stateDir, "sessions"), 0o700); err != nil {
		t.Fatalf("mkdir sessions: %v", err)
	}
	cases := []struct {
		id     string
		status protocol.SessionStatus
		want   protocol.SessionStatus
	}{
		{"s-done", protocol.SessionStatusDone, protocol.SessionStatusDone},
		{"s-error", protocol.SessionStatusError, protocol.SessionStatusError},
		{"s-idle", protocol.SessionStatusIdle, protocol.SessionStatusIdle},
		{"s-working", protocol.SessionStatusWorking, protocol.SessionStatusIdle},
		{"s-blocked", protocol.SessionStatusBlocked, protocol.SessionStatusIdle},
	}
	for _, tc := range cases {
		record := protocol.Session{
			Id:            tc.id,
			HarnessId:     protocol.HarnessId("status-test"),
			Cwd:           t.TempDir(),
			Status:        tc.status,
			Connected:     true,
			CreatedAt:     time.Now().UTC(),
			CompletionSeq: 2,
			SeenSeq:       1,
			Blocked:       &protocol.SessionBlocked{Kind: protocol.SessionBlockedKindQuestion},
		}
		payload, err := json.Marshal(record)
		if err != nil {
			t.Fatalf("encode record: %v", err)
		}
		if err := os.WriteFile(filepath.Join(stateDir, "sessions", tc.id+".json"), payload, 0o600); err != nil {
			t.Fatalf("write record: %v", err)
		}
	}

	manager := newManager(t, stateDir)
	for _, tc := range cases {
		snapshot, ok := manager.Snapshot(tc.id)
		if !ok {
			t.Fatalf("session %s missing", tc.id)
		}
		if snapshot.Session.Status != tc.want {
			t.Fatalf("session %s status = %s, want %s", tc.id, snapshot.Session.Status, tc.want)
		}
		if snapshot.Session.Connected {
			t.Fatalf("session %s connected = true, want false", tc.id)
		}
		if snapshot.Session.Blocked != nil {
			t.Fatalf("session %s blocked = %+v, want nil", tc.id, snapshot.Session.Blocked)
		}
		if snapshot.Session.CompletionSeq != 2 || snapshot.Session.SeenSeq != 1 {
			t.Fatalf("session %s seq = %d/%d, want 2/1", tc.id, snapshot.Session.CompletionSeq, snapshot.Session.SeenSeq)
		}
	}
}
