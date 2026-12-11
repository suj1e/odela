package session_test

import (
	"context"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
	"github.com/suj1e/odela/apps/core/internal/session"
)

func queuedFollowUps(t *testing.T, manager *session.Manager, sessionID string) []string {
	t.Helper()
	snapshot, ok := manager.Snapshot(sessionID)
	if !ok || snapshot.State == nil || snapshot.State.QueuedMessages == nil {
		return nil
	}
	values, _ := (*snapshot.State.QueuedMessages)["followUp"].([]string)
	return append([]string(nil), values...)
}

func promptFollowUp(t *testing.T, manager *session.Manager, sessionID, id, text string) {
	t.Helper()
	behavior := protocol.PromptStreamingBehaviorFollowUp
	if err := manager.Prompt(context.Background(), protocol.CommandPrompt{
		Id:                id,
		ProtocolVersion:   protocol.V1,
		SessionId:         sessionID,
		Text:              text,
		StreamingBehavior: &behavior,
	}); err != nil {
		t.Fatalf("queue prompt: %v", err)
	}
}

func TestCoreOwnsFollowUpQueueAndFlushesOnSettle(t *testing.T) {
	manager := newManager(t, t.TempDir())
	record := openTestSession(t, manager, t.TempDir())
	events, cancel, err := manager.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	defer cancel()

	prompt(t, manager, record.Id, "prompt-first")
	promptFollowUp(t, manager, record.Id, "prompt-second", "second queued prompt")

	snapshot, ok := manager.Snapshot(record.Id)
	if !ok || snapshot.Capabilities == nil || snapshot.Capabilities.QueueRemove == nil ||
		!*snapshot.Capabilities.QueueRemove || snapshot.Capabilities.QueuePromote == nil ||
		!*snapshot.Capabilities.QueuePromote {
		t.Fatalf("core queue capabilities = %+v", snapshot.Capabilities)
	}
	queued := queuedFollowUps(t, manager, record.Id)
	if len(queued) != 1 || queued[0] != "second queued prompt" {
		t.Fatalf("queued follow-ups = %v", queued)
	}

	drainTurn(t, manager, record.Id, events)
	drainTurn(t, manager, record.Id, events)
	if queued := queuedFollowUps(t, manager, record.Id); len(queued) != 0 {
		t.Fatalf("queue not drained: %v", queued)
	}
}

func TestCoreOwnedQueueCanRemoveAndClear(t *testing.T) {
	manager := newManager(t, t.TempDir())
	record := openTestSession(t, manager, t.TempDir())
	events, cancel, err := manager.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	defer cancel()

	prompt(t, manager, record.Id, "prompt-first")
	promptFollowUp(t, manager, record.Id, "prompt-second", "remove me")
	promptFollowUp(t, manager, record.Id, "prompt-third", "clear me")

	if err := manager.RemoveQueuedMessage(context.Background(), protocol.CommandQueueRemove{
		Id:              "remove-1",
		ProtocolVersion: protocol.V1,
		SessionId:       record.Id,
		Message:         "remove me",
		Queue:           protocol.QueueNameFollowUp,
	}); err != nil {
		t.Fatalf("remove queued message: %v", err)
	}
	if queued := queuedFollowUps(t, manager, record.Id); len(queued) != 1 || queued[0] != "clear me" {
		t.Fatalf("after remove = %v", queued)
	}

	if err := manager.ClearQueuedMessages(context.Background(), protocol.CommandQueueClear{
		Id:              "clear-1",
		ProtocolVersion: protocol.V1,
		SessionId:       record.Id,
	}); err != nil {
		t.Fatalf("clear queued messages: %v", err)
	}
	if queued := queuedFollowUps(t, manager, record.Id); len(queued) != 0 {
		t.Fatalf("after clear = %v", queued)
	}
	drainTurn(t, manager, record.Id, events)
}

func TestPromoteMovesOwnedFollowUpOutOfTheQueue(t *testing.T) {
	manager := newManager(t, t.TempDir())
	record := openTestSession(t, manager, t.TempDir())
	events, cancel, err := manager.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	defer cancel()

	prompt(t, manager, record.Id, "prompt-first")
	promptFollowUp(t, manager, record.Id, "prompt-second", "send now")
	if err := manager.PromoteQueuedMessage(context.Background(), protocol.CommandQueuePromote{
		Id:              "promote-1",
		ProtocolVersion: protocol.V1,
		SessionId:       record.Id,
		Message:         "send now",
	}); err != nil {
		t.Fatalf("promote queued message: %v", err)
	}
	if queued := queuedFollowUps(t, manager, record.Id); len(queued) != 0 {
		t.Fatalf("after promote = %v", queued)
	}
	// Let the active first turn finish; the promoted prompt is a real harness
	// command, not a local queue entry.
	drainTurn(t, manager, record.Id, events)
	time.Sleep(20 * time.Millisecond)
}
