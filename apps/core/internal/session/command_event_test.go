package session_test

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
	"github.com/suj1e/odela/apps/core/internal/session"
)

type eventAdapter struct {
	events chan protocol.Event
}

func (eventAdapter) ID() protocol.HarnessId { return protocol.HarnessId("event-test") }

func (eventAdapter) Capabilities() harness.Capabilities {
	return harness.Capabilities{Commands: true, CommandOutput: true}
}

func (a eventAdapter) Spawn(context.Context, harness.SpawnInput) (harness.Process, error) {
	return &eventProcess{events: a.events}, nil
}

func (eventAdapter) ReadTranscript(context.Context, protocol.Session) ([]protocol.Message, error) {
	return nil, nil
}

type eventProcess struct {
	events    chan protocol.Event
	closeOnce sync.Once
}

func (p *eventProcess) Events() <-chan protocol.Event                { return p.events }
func (p *eventProcess) Send(context.Context, protocol.Command) error { return nil }
func (p *eventProcess) Close(context.Context) error {
	p.closeOnce.Do(func() { close(p.events) })
	return nil
}

func TestLocalCommandCompletionAndSessionUpdate(t *testing.T) {
	registry := harness.NewRegistry()
	events := make(chan protocol.Event, 4)
	if err := registry.Register(eventAdapter{events: events}); err != nil {
		t.Fatalf("register adapter: %v", err)
	}
	manager, err := session.NewManager(registry, session.Options{StateDir: t.TempDir()})
	if err != nil {
		t.Fatalf("new manager: %v", err)
	}
	t.Cleanup(func() { _ = manager.Close() })
	record, err := manager.Open(context.Background(), protocol.CommandSessionOpen{
		Id:              "open-event",
		ProtocolVersion: protocol.V1,
		HarnessId:       protocol.HarnessId("event-test"),
		Cwd:             t.TempDir(),
	})
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	if err := manager.SetModel(context.Background(), protocol.CommandModelSet{
		Id:              "model-local",
		ProtocolVersion: protocol.V1,
		SessionId:       record.Id,
		Model:           "magpie/example",
		Type:            protocol.CommandTypeModelSet,
	}); err != nil {
		t.Fatalf("set model: %v", err)
	}
	assertStatus(t, manager, record.Id, protocol.SessionStatusIdle)

	if err := manager.Prompt(context.Background(), protocol.CommandPrompt{
		Id:              "prompt-local",
		ProtocolVersion: protocol.V1,
		SessionId:       record.Id,
		Text:            "/model",
	}); err != nil {
		t.Fatalf("prompt: %v", err)
	}
	assertStatus(t, manager, record.Id, protocol.SessionStatusRunning)

	var completed protocol.Event
	if err := completed.FromEventCommandCompleted(protocol.EventCommandCompleted{
		ProtocolVersion: protocol.V1,
		RequestId:       "prompt-local",
		SessionId:       record.Id,
		Status:          protocol.CommandCompletionStatusCompleted,
		Type:            protocol.EventTypeCommandCompleted,
	}); err != nil {
		t.Fatalf("encode command completed: %v", err)
	}
	events <- completed
	assertStatus(t, manager, record.Id, protocol.SessionStatusIdle)

	title := "Harness title"
	model := "magpie/example"
	thinking := "high"
	var updated protocol.Event
	if err := updated.FromEventSessionUpdated(protocol.EventSessionUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       record.Id,
		Title:           &title,
		Model:           &model,
		ThinkingLevel:   &thinking,
		Type:            protocol.EventTypeSessionUpdated,
	}); err != nil {
		t.Fatalf("encode session updated: %v", err)
	}
	events <- updated
	deadline := time.Now().Add(time.Second)
	for {
		snapshot, ok := manager.Snapshot(record.Id)
		if !ok {
			t.Fatal("snapshot missing")
		}
		if snapshot.Session.Title != nil && *snapshot.Session.Title == title &&
			snapshot.State != nil && snapshot.State.Model != nil && *snapshot.State.Model == model {
			if snapshot.State.ThinkingLevel == nil || *snapshot.State.ThinkingLevel != thinking {
				t.Fatalf("thinking level = %v", snapshot.State.ThinkingLevel)
			}
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("session update not applied: %+v", snapshot)
		}
		time.Sleep(10 * time.Millisecond)
	}
}

func assertStatus(t *testing.T, manager *session.Manager, sessionID string, want protocol.SessionStatus) {
	t.Helper()
	deadline := time.Now().Add(time.Second)
	for {
		snapshot, ok := manager.Snapshot(sessionID)
		if !ok {
			t.Fatal("snapshot missing")
		}
		if snapshot.Session.Status == want {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("status = %s, want %s", snapshot.Session.Status, want)
		}
		time.Sleep(10 * time.Millisecond)
	}
}
