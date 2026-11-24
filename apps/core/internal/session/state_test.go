package session_test

import (
	"context"
	"sync"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
	"github.com/suj1e/odela/apps/core/internal/session"
)

type stateAdapter struct{}

func (stateAdapter) ID() protocol.HarnessId { return protocol.HarnessId("state-test") }

func (stateAdapter) Capabilities() harness.Capabilities {
	return harness.Capabilities{Commands: true, ModelPicker: true, Resume: true}
}

func (stateAdapter) Spawn(context.Context, harness.SpawnInput) (harness.Process, error) {
	return &stateProcess{events: make(chan protocol.Event)}, nil
}

func (stateAdapter) ReadTranscript(context.Context, protocol.Session) ([]protocol.Message, error) {
	return nil, nil
}

type stateProcess struct {
	events    chan protocol.Event
	closeOnce sync.Once
}

func (p *stateProcess) Events() <-chan protocol.Event { return p.events }

func (p *stateProcess) Send(context.Context, protocol.Command) error { return nil }

func (p *stateProcess) Close(context.Context) error {
	p.closeOnce.Do(func() { close(p.events) })
	return nil
}

func (p *stateProcess) State() *protocol.SessionState {
	model := "example-state-model"
	thinking := "high"
	return &protocol.SessionState{
		Model:         &model,
		ThinkingLevel: &thinking,
		ContextUsage: &struct {
			ContextWindow int     `json:"contextWindow"`
			Percent       float32 `json:"percent"`
			Tokens        int     `json:"tokens"`
		}{ContextWindow: 200000, Percent: 0.25, Tokens: 50000},
	}
}

func TestSnapshotIncludesHarnessState(t *testing.T) {
	stateDir := t.TempDir()
	registry := harness.NewRegistry()
	if err := registry.Register(stateAdapter{}); err != nil {
		t.Fatalf("register state adapter: %v", err)
	}
	first, err := session.NewManager(registry, session.Options{StateDir: stateDir})
	if err != nil {
		t.Fatalf("new manager: %v", err)
	}
	record, err := first.Open(context.Background(), protocol.CommandSessionOpen{
		Id:              "open-state",
		ProtocolVersion: protocol.V1,
		HarnessId:       protocol.HarnessId("state-test"),
		Cwd:             t.TempDir(),
	})
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	snapshot, ok := first.Snapshot(record.Id)
	if !ok || snapshot.State == nil {
		t.Fatalf("snapshot state = %+v", snapshot.State)
	}
	if snapshot.State.Model == nil || *snapshot.State.Model != "example-state-model" {
		t.Fatalf("state model = %v", snapshot.State.Model)
	}
	if snapshot.State.ThinkingLevel == nil || *snapshot.State.ThinkingLevel != "high" {
		t.Fatalf("state thinking = %v", snapshot.State.ThinkingLevel)
	}
	if snapshot.State.ContextUsage == nil || snapshot.State.ContextUsage.Tokens != 50000 {
		t.Fatalf("state context usage = %+v", snapshot.State.ContextUsage)
	}
	if snapshot.Capabilities == nil || !snapshot.Capabilities.Commands ||
		!snapshot.Capabilities.ModelPicker || !snapshot.Capabilities.Resume ||
		snapshot.Capabilities.CommandOutput {
		t.Fatalf("capabilities = %+v", snapshot.Capabilities)
	}
	if err := first.Close(); err != nil {
		t.Fatalf("close first manager: %v", err)
	}

	second, err := session.NewManager(registry, session.Options{StateDir: stateDir})
	if err != nil {
		t.Fatalf("restart manager: %v", err)
	}
	t.Cleanup(func() { second.Close() })
	restored, ok := second.Snapshot(record.Id)
	if !ok || restored.State == nil {
		t.Fatalf("restored state = %+v", restored.State)
	}
	if restored.State.Model == nil || *restored.State.Model != "example-state-model" {
		t.Fatalf("restored model = %v", restored.State.Model)
	}
}
