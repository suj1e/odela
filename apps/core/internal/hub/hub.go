// Package hub fans daemon events out to subscribed connections.
package hub

import (
	"sync"

	"github.com/suj1e/odela/apps/core/internal/model"
)

const subscriberBuffer = 64

// Hub tracks event subscribers and publishes events without blocking.
type Hub struct {
	mu   sync.Mutex
	subs map[*Subscription]struct{}
}

// New returns an empty Hub.
func New() *Hub {
	return &Hub{subs: make(map[*Subscription]struct{})}
}

// Subscription is one events.subscribe stream. C is closed when the
// subscription ends (explicitly or because the subscriber fell behind).
type Subscription struct {
	C   chan model.Event
	hub *Hub
}

// Subscribe registers a new bounded event stream.
func (h *Hub) Subscribe() *Subscription {
	sub := &Subscription{C: make(chan model.Event, subscriberBuffer), hub: h}
	h.mu.Lock()
	h.subs[sub] = struct{}{}
	h.mu.Unlock()
	return sub
}

// Close removes the subscription and closes its channel once.
func (s *Subscription) Close() {
	if s == nil || s.hub == nil {
		return
	}
	s.hub.remove(s)
}

// Count returns the number of active event subscribers.
func (h *Hub) Count() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.subs)
}

// Publish delivers ev to every subscriber. A subscriber whose buffer is full
// is dropped and disconnected so the daemon never blocks on slow clients.
func (h *Hub) Publish(ev model.Event) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for sub := range h.subs {
		select {
		case sub.C <- ev:
		default:
			delete(h.subs, sub)
			close(sub.C)
		}
	}
}

func (h *Hub) remove(s *Subscription) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if _, ok := h.subs[s]; ok {
		delete(h.subs, s)
		close(s.C)
	}
}
