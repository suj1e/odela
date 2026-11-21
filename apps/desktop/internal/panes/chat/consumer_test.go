package chat

import (
	"context"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// streamClient is a core client whose events the test feeds by hand.
type streamClient struct {
	events chan protocol.Event
}

func (c streamClient) Send(context.Context, protocol.Command) error { return nil }
func (c streamClient) Events() <-chan protocol.Event                { return c.events }
func (c streamClient) Snapshot(context.Context) (protocol.EventSessionSnapshot, error) {
	return protocol.EventSessionSnapshot{}, nil
}
func (c streamClient) Reconnect(context.Context) error { return nil }
func (c streamClient) Status() client.CoreStatus {
	return client.CoreStatus{State: client.StateConnected}
}

func TestConsumerAppliesEventsAndRequestsFrames(t *testing.T) {
	events := make(chan protocol.Event, 1)
	pane := New(streamClient{events: events}, "session-1")
	defer pane.Close()

	frames := make(chan struct{}, 4)
	pane.SetInvalidate(func() {
		select {
		case frames <- struct{}{}:
		default:
		}
	})

	var started protocol.Event
	if err := started.FromEventTurnStarted(protocol.EventTurnStarted{
		Seq:       9,
		SessionId: "session-1",
		TurnId:    "turn-9",
		Type:      protocol.EventTypeTurnStarted,
	}); err != nil {
		t.Fatalf("event: %v", err)
	}
	events <- started

	select {
	case <-frames:
	case <-time.After(2 * time.Second):
		t.Fatal("event did not request a frame")
	}

	pane.mu.Lock()
	seq := pane.lastSeq
	active := pane.turnActive
	entries := len(pane.entries)
	pane.mu.Unlock()
	if seq != 9 {
		t.Fatalf("lastSeq = %d, want 9", seq)
	}
	if !active {
		t.Fatal("turn.started did not mark the turn active")
	}
	if entries != 0 {
		t.Fatalf("turn.started added %d debug rows, want none", entries)
	}
}

func TestCloseStopsConsumer(t *testing.T) {
	pane := New(streamClient{events: make(chan protocol.Event)}, "session-1")
	done := make(chan struct{})
	go func() {
		_ = pane.Close()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("Close did not stop the consumer")
	}
	if err := pane.Close(); err != nil {
		t.Fatalf("second Close: %v", err)
	}
}
