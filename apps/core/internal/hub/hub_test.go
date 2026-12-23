package hub_test

import (
	"testing"

	"github.com/suj1e/odela/apps/core/internal/hub"
	"github.com/suj1e/odela/apps/core/internal/model"
)

func TestHubSubscribePublishAndClose(t *testing.T) {
	h := hub.New()
	if h.Count() != 0 {
		t.Fatalf("initial count = %d", h.Count())
	}
	a := h.Subscribe()
	b := h.Subscribe()
	if h.Count() != 2 {
		t.Fatalf("count after subscribe = %d", h.Count())
	}
	ev := model.Event{Type: model.EventMessageCreated, TS: "2026-01-01T00:00:00.000Z", BotID: "odela"}
	h.Publish(ev)
	gotA := <-a.C
	gotB := <-b.C
	if gotA.Type != ev.Type || gotA.BotID != "odela" || gotB.Type != ev.Type {
		t.Fatalf("delivered = %+v / %+v", gotA, gotB)
	}
	a.Close()
	a.Close() // idempotent
	if h.Count() != 1 {
		t.Fatalf("count after close = %d", h.Count())
	}
	select {
	case _, ok := <-a.C:
		if ok {
			t.Fatal("closed subscription channel still open")
		}
	default:
		t.Fatal("closed subscription channel not closed")
	}
	h.Publish(ev)
	select {
	case <-b.C:
	default:
		t.Fatal("remaining subscriber did not receive event")
	}
	b.Close()
	if h.Count() != 0 {
		t.Fatalf("final count = %d", h.Count())
	}
}

func TestHubDropsSlowSubscriberWithoutBlocking(t *testing.T) {
	h := hub.New()
	slow := h.Subscribe()
	for i := 0; i < subscriberCapacity()+2; i++ {
		h.Publish(model.Event{Type: model.EventBotStatus, TS: "2026-01-01T00:00:00.000Z", BotID: "odela"})
	}
	if h.Count() != 0 {
		t.Fatalf("slow subscriber still registered: count=%d", h.Count())
	}
	drained := 0
	for range slow.C {
		drained++
	}
	if drained != subscriberCapacity() {
		t.Fatalf("drained %d buffered events, want %d", drained, subscriberCapacity())
	}
	// New subscribers still work after a slow one was dropped.
	fast := h.Subscribe()
	h.Publish(model.Event{Type: model.EventBotDeleted, TS: "2026-01-01T00:00:00.000Z", BotID: "odela"})
	if ev := <-fast.C; ev.Type != model.EventBotDeleted {
		t.Fatalf("fast event = %+v", ev)
	}
	fast.Close()
}

func subscriberCapacity() int { return 64 }
