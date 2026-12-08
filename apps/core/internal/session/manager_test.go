package session_test

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/session/testharness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
	"github.com/suj1e/odela/apps/core/internal/session"
)

const waitTimeout = 3 * time.Second

func newManager(t *testing.T, stateDir string) *session.Manager {
	t.Helper()
	registry := harness.NewRegistry()
	if err := registry.Register(testharness.New()); err != nil {
		t.Fatalf("register test harness: %v", err)
	}
	manager, err := session.NewManager(registry, session.Options{StateDir: stateDir})
	if err != nil {
		t.Fatalf("new manager: %v", err)
	}
	t.Cleanup(func() { manager.Close() })
	return manager
}

func openTestSession(t *testing.T, manager *session.Manager, cwd string) protocol.Session {
	t.Helper()
	record, err := manager.Open(context.Background(), protocol.CommandSessionOpen{
		Id:              "open-1",
		ProtocolVersion: protocol.V1,
		HarnessId:       testharness.ID,
		Cwd:             cwd,
	})
	if err != nil {
		t.Fatalf("open session: %v", err)
	}
	return record
}

func prompt(t *testing.T, manager *session.Manager, sessionID, id string) {
	t.Helper()
	if err := manager.Prompt(context.Background(), protocol.CommandPrompt{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Text:            "hello test harness",
	}); err != nil {
		t.Fatalf("prompt: %v", err)
	}
}

func respond(t *testing.T, manager *session.Manager, sessionID, requestID, id string) {
	t.Helper()
	value := map[string]interface{}{"value": "readme"}
	if err := manager.Respond(context.Background(), protocol.CommandUiResponse{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		RequestId:       requestID,
		Action:          protocol.UiResponseActionSubmit,
		Value:           &value,
	}); err != nil {
		t.Fatalf("respond: %v", err)
	}
}

func eventType(t *testing.T, event protocol.Event) string {
	t.Helper()
	disc, err := event.Discriminator()
	if err != nil {
		t.Fatalf("event discriminator: %v", err)
	}
	return disc
}

func eventSeq(t *testing.T, event protocol.Event) int {
	t.Helper()
	raw, err := event.MarshalJSON()
	if err != nil {
		t.Fatalf("marshal event: %v", err)
	}
	var meta struct {
		Seq int `json:"seq"`
	}
	if err := json.Unmarshal(raw, &meta); err != nil {
		t.Fatalf("unmarshal seq: %v", err)
	}
	return meta.Seq
}

// drainTurn reads events until the session settles, answering UI requests so
// the test turn can finish.
func drainTurn(t *testing.T, manager *session.Manager, sessionID string, events <-chan protocol.Event) []protocol.Event {
	t.Helper()
	collected := make([]protocol.Event, 0, 16)
	deadline := time.After(waitTimeout)
	for {
		select {
		case event, ok := <-events:
			if !ok {
				t.Fatalf("event stream closed before settle; got %d events", len(collected))
			}
			collected = append(collected, event)
			disc := eventType(t, event)
			if disc == string(protocol.EventTypeUiRequested) {
				requested, err := event.AsEventUiRequested()
				if err != nil {
					t.Fatalf("decode ui.requested: %v", err)
				}
				respond(t, manager, sessionID, requested.Request.Id, "response-"+requested.Request.Id)
			}
			if disc == string(protocol.EventTypeSessionSettled) {
				return collected
			}
		case <-deadline:
			t.Fatalf("timed out waiting for session.settled; got types %v", typesOf(t, collected))
		}
	}
}

func typesOf(t *testing.T, events []protocol.Event) []string {
	t.Helper()
	types := make([]string, len(events))
	for i, event := range events {
		types[i] = eventType(t, event)
	}
	return types
}

func TestOpenBroadcastsSessionUpdated(t *testing.T) {
	manager := newManager(t, t.TempDir())
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	events, unsubscribe := manager.SubscribeEvents(ctx)
	defer unsubscribe()

	record := openTestSession(t, manager, "/tmp/work")
	deadline := time.After(waitTimeout)
	for {
		select {
		case event, ok := <-events:
			if !ok {
				t.Fatal("event stream closed before session.updated")
			}
			if eventType(t, event) != string(protocol.EventTypeSessionUpdated) {
				continue
			}
			updated, err := event.AsEventSessionUpdated()
			if err != nil {
				t.Fatalf("decode session.updated: %v", err)
			}
			if updated.SessionId == record.Id {
				return
			}
		case <-deadline:
			t.Fatal("timed out waiting for session.updated after open")
		}
	}
}

func TestDeleteBroadcastsSessionDeleted(t *testing.T) {
	manager := newManager(t, t.TempDir())
	record := openTestSession(t, manager, "/tmp/work")

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	events, unsubscribe := manager.SubscribeEvents(ctx)
	defer unsubscribe()

	if err := manager.Delete(ctx, record.Id); err != nil {
		t.Fatalf("delete: %v", err)
	}
	deadline := time.After(waitTimeout)
	for {
		select {
		case event, ok := <-events:
			if !ok {
				t.Fatal("event stream closed before session.deleted")
			}
			if eventType(t, event) != string(protocol.EventTypeSessionDeleted) {
				continue
			}
			deleted, err := event.AsEventSessionDeleted()
			if err != nil {
				t.Fatalf("decode session.deleted: %v", err)
			}
			if deleted.SessionId == record.Id {
				return
			}
		case <-deadline:
			t.Fatal("timed out waiting for session.deleted")
		}
	}
}

func TestDeleteRemovesSessionRecord(t *testing.T) {
	manager := newManager(t, t.TempDir())
	record := openTestSession(t, manager, "/tmp/work")
	if _, ok := manager.Snapshot(record.Id); !ok {
		t.Fatal("session missing before delete")
	}
	if err := manager.Delete(context.Background(), record.Id); err != nil {
		t.Fatal(err)
	}
	if _, ok := manager.Snapshot(record.Id); ok {
		t.Fatal("session still present after delete")
	}
}
