package session_test

import (
	"context"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
	"github.com/suj1e/odela/apps/core/internal/session"
)

type reconcileAdapter struct {
	mu      sync.Mutex
	history []protocol.Message
	process *reconcileProcess
}

func (a *reconcileAdapter) ID() protocol.HarnessId { return protocol.HarnessId("reconcile-test") }
func (a *reconcileAdapter) Capabilities() harness.Capabilities {
	return harness.Capabilities{Resume: true}
}
func (a *reconcileAdapter) Spawn(context.Context, harness.SpawnInput) (harness.Process, error) {
	if a.process == nil {
		a.process = &reconcileProcess{events: make(chan protocol.Event, 8)}
	}
	return a.process, nil
}
func (a *reconcileAdapter) ReadTranscript(context.Context, protocol.Session) ([]protocol.Message, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return append([]protocol.Message(nil), a.history...), nil
}
func (a *reconcileAdapter) setHistory(messages ...protocol.Message) {
	a.mu.Lock()
	a.history = messages
	a.mu.Unlock()
}

type reconcileProcess struct {
	mu       sync.Mutex
	events   chan protocol.Event
	switches []string
	since    []string
	sent     []protocol.Command
	name     string
}

func (p *reconcileProcess) SessionName() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.name
}

func (p *reconcileProcess) Events() <-chan protocol.Event { return p.events }
func (p *reconcileProcess) Send(_ context.Context, cmd protocol.Command) error {
	p.mu.Lock()
	p.sent = append(p.sent, cmd)
	p.mu.Unlock()
	return nil
}
func (p *reconcileProcess) Close(context.Context) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.events != nil {
		close(p.events)
		p.events = nil
	}
	return nil
}
func (p *reconcileProcess) SwitchSession(_ context.Context, path string) error {
	p.mu.Lock()
	p.switches = append(p.switches, path)
	p.mu.Unlock()
	return nil
}
func (p *reconcileProcess) SessionEntries(_ context.Context, since string) (protocol.SessionTree, error) {
	p.mu.Lock()
	p.since = append(p.since, since)
	p.mu.Unlock()
	return protocol.SessionTree{Entries: []protocol.SessionEntry{{Id: "entry-external", Kind: "message"}}}, nil
}

func TestPromptReconcilesNativeSessionBeforeSending(t *testing.T) {
	adapter := &reconcileAdapter{}
	adapter.process = &reconcileProcess{events: make(chan protocol.Event, 8), name: "Pi title from TUI"}
	registry := harness.NewRegistry()
	if err := registry.Register(adapter); err != nil {
		t.Fatalf("register: %v", err)
	}
	manager, err := session.NewManager(registry, session.Options{StateDir: t.TempDir()})
	if err != nil {
		t.Fatalf("manager: %v", err)
	}
	t.Cleanup(func() { _ = manager.Close() })
	record, err := manager.Open(context.Background(), protocol.CommandSessionOpen{
		Id:              "open-reconcile",
		ProtocolVersion: protocol.V1,
		HarnessId:       adapter.ID(),
		Cwd:             t.TempDir(),
	})
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	if record.NativeSessionFile == nil {
		t.Fatal("native session file missing")
	}
	if err := os.WriteFile(*record.NativeSessionFile, []byte("\n"), 0o600); err != nil {
		t.Fatalf("write native session: %v", err)
	}
	text := "from terminal"
	adapter.setHistory(protocol.Message{
		Id:    "pi-user-external",
		Role:  protocol.MessageRoleUser,
		Parts: []protocol.MessagePart{{Type: protocol.MessagePartTypeText, Text: &text}},
	})
	events, cancel, err := manager.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	defer cancel()

	if err := manager.Prompt(context.Background(), protocol.CommandPrompt{
		Id:              "prompt-reconcile",
		ProtocolVersion: protocol.V1,
		SessionId:       record.Id,
		Text:            "what did I say?",
	}); err != nil {
		t.Fatalf("prompt: %v", err)
	}
	after, _ := manager.Snapshot(record.Id)
	if after.Session.Title == nil || *after.Session.Title != "Pi title from TUI" {
		t.Fatalf("title = %v, want Pi title from TUI", after.Session.Title)
	}

	adapter.process.mu.Lock()
	if len(adapter.process.switches) != 1 {
		t.Fatalf("switches = %v, want one", adapter.process.switches)
	}
	if len(adapter.process.since) != 1 || adapter.process.since[0] != "" {
		t.Fatalf("first since = %v, want empty", adapter.process.since)
	}
	sent := adapter.process.sent
	adapter.process.mu.Unlock()
	if len(sent) != 1 {
		t.Fatalf("sent commands = %d, want 1", len(sent))
	}

	deadline := time.After(waitTimeout)
	for {
		select {
		case event := <-events:
			if eventType(t, event) == string(protocol.EventTypeMessageCompleted) {
				goto reconciled
			}
		case <-deadline:
			t.Fatal("timed out waiting for reconciled message event")
		}
	}
reconciled:
	snapshot, ok := manager.Snapshot(record.Id)
	if !ok || len(snapshot.Messages) != 1 || snapshot.Messages[0].Id != "pi-user-external" {
		t.Fatalf("snapshot messages = %+v", snapshot.Messages)
	}

	// Let the first prompt's turn settle before sending the next prompt; core
	// now owns prompts that arrive while a turn is active.
	adapter.process.events <- sessionSettled(t, record.Id, protocol.SettleReasonIdle)
	assertStatus(t, manager, record.Id, protocol.SessionStatusIdle)

	// The next reconcile must use the last entry id as its cursor.
	if err := manager.Prompt(context.Background(), protocol.CommandPrompt{
		Id:              "prompt-reconcile-2",
		ProtocolVersion: protocol.V1,
		SessionId:       record.Id,
		Text:            "again",
	}); err != nil {
		t.Fatalf("second prompt: %v", err)
	}
	adapter.process.mu.Lock()
	defer adapter.process.mu.Unlock()
	if len(adapter.process.since) != 2 || adapter.process.since[1] != "entry-external" {
		t.Fatalf("second since = %v, want entry-external", adapter.process.since)
	}
}
