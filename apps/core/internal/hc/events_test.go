package hc

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/fakehc"
)

func seedHCFakeTerminal(t *testing.T, statePath, id, name, status string) {
	t.Helper()
	updateFake(t, statePath, func(st *fakehc.State) {
		st.Terminals[id] = &fakehc.Terminal{
			Name: name, State: "live", Status: status, Labels: ManagedLabels(id),
		}
	})
}

type watchCapture struct {
	snapshots chan []Terminal
	events    chan Event
	errors    chan error
	done      chan struct{}
}

func startWatch(t *testing.T, c *Client, ctx context.Context) *watchCapture {
	t.Helper()
	cap := &watchCapture{
		snapshots: make(chan []Terminal, 8),
		events:    make(chan Event, 32),
		errors:    make(chan error, 8),
		done:      make(chan struct{}),
	}
	go func() {
		defer close(cap.done)
		c.WatchEvents(ctx, ManagedFilterLabels(), EventHandlers{
			Snapshot: func(terms []Terminal) { cap.snapshots <- terms },
			Event:    func(ev Event) { cap.events <- ev },
			OnError:  func(err error) { cap.errors <- err },
		})
	}()
	return cap
}

func (w *watchCapture) recentErrors() []error {
	var out []error
	for {
		select {
		case err := <-w.errors:
			out = append(out, err)
		default:
			return out
		}
	}
}

func (w *watchCapture) nextSnapshot(t *testing.T, timeout time.Duration, match func([]Terminal) bool) []Terminal {
	t.Helper()
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	for {
		select {
		case snap := <-w.snapshots:
			if match(snap) {
				return snap
			}
		case <-w.done:
			t.Fatalf("watch stopped before expected snapshot (recent errors: %v)", w.recentErrors())
		case <-timer.C:
			t.Fatalf("timed out waiting for snapshot (recent errors: %v)", w.recentErrors())
		}
	}
}

func (w *watchCapture) nextEvent(t *testing.T, timeout time.Duration, match func(Event) bool) Event {
	t.Helper()
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	for {
		select {
		case ev := <-w.events:
			if match(ev) {
				return ev
			}
		case <-w.done:
			t.Fatalf("watch stopped before expected event (recent errors: %v)", w.recentErrors())
		case <-timer.C:
			t.Fatalf("timed out waiting for event (recent errors: %v)", w.recentErrors())
		}
	}
}

func hasTerminalStatus(terms []Terminal, id, status string) bool {
	for _, term := range terms {
		if term.Address != id {
			continue
		}
		if status == "" {
			return term.Status == nil
		}
		return term.Status != nil && term.Status.State == status
	}
	return false
}

func TestWatchEventsSnapshotStatusMissedReconnectHeartbeat(t *testing.T) {
	c, statePath := newTestClient(t)
	c.Heartbeat = 150 * time.Millisecond
	c.EventBackoff = 20 * time.Millisecond
	seedHCFakeTerminal(t, statePath, "t1", "alpha", "idle")
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	w := startWatch(t, c, ctx)

	w.nextSnapshot(t, 5*time.Second, func(terms []Terminal) bool { return hasTerminalStatus(terms, "t1", "idle") })
	before := readFake(t, statePath).SubscribeCount

	// Fake emits heartbeats every 20ms, so a 150ms watchdog must not reconnect.
	time.Sleep(250 * time.Millisecond)
	if got := readFake(t, statePath).SubscribeCount; got != before {
		t.Fatalf("heartbeat did not keep connection alive: subscribe count %d -> %d", before, got)
	}

	updateFake(t, statePath, func(st *fakehc.State) { st.Terminals["t1"].Status = "working" })
	ev := w.nextEvent(t, 5*time.Second, func(ev Event) bool { return ev.Type == "status" && ev.Terminal == "t1" })
	var statusData struct {
		Status *Status `json:"status"`
	}
	if err := json.Unmarshal(ev.Data, &statusData); err != nil || statusData.Status == nil || statusData.Status.State != "working" {
		t.Fatalf("status event data = %s, err=%v", ev.Data, err)
	}

	// Missed marker -> fresh snapshot replaces state (done) and re-subscribes.
	beforeMissed := readFake(t, statePath).SubscribeCount
	updateFake(t, statePath, func(st *fakehc.State) {
		st.Terminals["t1"].Status = "done"
		st.MissedPulse++
	})
	w.nextSnapshot(t, 5*time.Second, func(terms []Terminal) bool { return hasTerminalStatus(terms, "t1", "done") })
	if got := readFake(t, statePath).SubscribeCount; got <= beforeMissed {
		t.Fatalf("missed did not resubscribe: count %d -> %d", beforeMissed, got)
	}

	// Event connection process exit -> reconnect with fresh snapshot.
	beforeDrop := readFake(t, statePath).SubscribeCount
	updateFake(t, statePath, func(st *fakehc.State) {
		st.Terminals["t1"].Status = "error"
		st.DropWatchers++
	})
	w.nextSnapshot(t, 5*time.Second, func(terms []Terminal) bool { return hasTerminalStatus(terms, "t1", "error") })
	if got := readFake(t, statePath).SubscribeCount; got <= beforeDrop {
		t.Fatalf("drop did not reconnect: count %d -> %d", beforeDrop, got)
	}

	// Sequence gap without missed marker -> resubscribe/snapshot reconcile.
	beforeGap := readFake(t, statePath).SubscribeCount
	updateFake(t, statePath, func(st *fakehc.State) {
		st.Terminals["t1"].Status = "blocked"
		st.SeqJump = 4
	})
	w.nextSnapshot(t, 5*time.Second, func(terms []Terminal) bool { return hasTerminalStatus(terms, "t1", "blocked") })
	if got := readFake(t, statePath).SubscribeCount; got <= beforeGap {
		t.Fatalf("seq gap did not resubscribe: count %d -> %d", beforeGap, got)
	}

	// Stop heartbeats -> watchdog timeout -> reconnect/resubscribe.
	beforeTimeout := readFake(t, statePath).SubscribeCount
	updateFake(t, statePath, func(st *fakehc.State) { st.StopHeartbeat = true })
	w.nextSnapshot(t, 5*time.Second, func(terms []Terminal) bool { return hasTerminalStatus(terms, "t1", "blocked") })
	if got := readFake(t, statePath).SubscribeCount; got <= beforeTimeout {
		t.Fatalf("heartbeat timeout did not resubscribe: count %d -> %d", beforeTimeout, got)
	}

	cancel()
	select {
	case <-w.done:
	case <-time.After(2 * time.Second):
		t.Fatal("WatchEvents did not stop on ctx cancel")
	}
}

func TestSubscribeHandshakeIndependentFromHeartbeatWatchdog(t *testing.T) {
	c, statePath := newTestClient(t)
	// A heartbeat interval far shorter than process spawn/subscribe latency.
	// The pre-subscribe handshake must use its own timeout instead of being
	// killed by the post-subscribe heartbeat watchdog.
	c.Heartbeat = time.Millisecond
	c.EventBackoff = 10 * time.Millisecond
	seedHCFakeTerminal(t, statePath, "t1", "alpha", "idle")
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	w := startWatch(t, c, ctx)
	w.nextSnapshot(t, 5*time.Second, func(terms []Terminal) bool { return hasTerminalStatus(terms, "t1", "idle") })
	if c.subscribeTimeout() < minSubscribeHandshake {
		t.Fatalf("subscribeTimeout = %s, want >= %s", c.subscribeTimeout(), minSubscribeHandshake)
	}
	cancel()
	select {
	case <-w.done:
	case <-time.After(2 * time.Second):
		t.Fatal("WatchEvents did not stop on ctx cancel")
	}
}
