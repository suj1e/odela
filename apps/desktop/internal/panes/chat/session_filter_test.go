package chat

import (
	"testing"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func TestSetSessionClearsAndFiltersEvents(t *testing.T) {
	events := make(chan protocol.Event, 4)
	pane := New(streamClient{events: events}, "s1")
	defer pane.Close()
	pane.Seed(protocol.SessionSnapshot{
		Seq:     2,
		Session: protocol.Session{Id: "s1"},
		Messages: []protocol.Message{{
			Id: "m1", SessionId: "s1", Role: protocol.MessageRoleAssistant,
			CreatedAt: time.Now(),
			Parts: []protocol.MessagePart{{
				Id: "p1", Text: new("旧会话"), Type: protocol.MessagePartTypeText,
			}},
		}},
		UiRequests: []protocol.UiRequest{{
			Id: "ui-old", SessionId: "s1", Method: protocol.UiMethodConfirm, Title: "旧问题",
		}},
	})
	frames := make(chan struct{}, 4)
	pane.SetInvalidate(func() {
		select {
		case frames <- struct{}{}:
		default:
		}
	})

	pane.SetSession("s2")
	// SetSession itself asks for a frame; only the event's frame matters here.
	select {
	case <-frames:
	default:
	}
	pane.mu.Lock()
	entries, pending, session := len(pane.entries), len(pane.pending), pane.sessionID
	pane.mu.Unlock()
	if entries != 0 || pending != 0 || session != "s2" {
		t.Fatalf("after SetSession entries=%d pending=%d session=%q", entries, pending, session)
	}

	// An event from the old session is dropped without a frame.
	events <- testEvent(t, func(e *protocol.Event) error {
		return e.FromEventTurnStarted(protocol.EventTurnStarted{
			Seq: 10, SessionId: "s1", TurnId: "old", Type: protocol.EventTypeTurnStarted,
		})
	})
	time.Sleep(50 * time.Millisecond)
	pane.mu.Lock()
	if pane.lastSeq != 0 {
		pane.mu.Unlock()
		t.Fatalf("old session event applied, seq=%d", pane.lastSeq)
	}
	pane.mu.Unlock()
	select {
	case <-frames:
		t.Fatal("old session event requested a frame")
	default:
	}

	events <- testEvent(t, func(e *protocol.Event) error {
		return e.FromEventTurnStarted(protocol.EventTurnStarted{
			Seq: 11, SessionId: "s2", TurnId: "new", Type: protocol.EventTypeTurnStarted,
		})
	})
	select {
	case <-frames:
	case <-time.After(2 * time.Second):
		t.Fatal("new session event did not request a frame")
	}
	pane.mu.Lock()
	seq := pane.lastSeq
	pane.mu.Unlock()
	if seq != 11 {
		t.Fatalf("lastSeq = %d, want 11", seq)
	}
}
