package hc

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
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
		case <-timer.C:
			t.Fatal("timed out waiting for snapshot")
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
		case <-timer.C:
			t.Fatal("timed out waiting for event")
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

	w.nextSnapshot(t, 2*time.Second, func(terms []Terminal) bool { return hasTerminalStatus(terms, "t1", "idle") })
	before := readFake(t, statePath).SubscribeCount

	// Fake emits heartbeats every 20ms, so a 150ms watchdog must not reconnect.
	time.Sleep(250 * time.Millisecond)
	if got := readFake(t, statePath).SubscribeCount; got != before {
		t.Fatalf("heartbeat did not keep connection alive: subscribe count %d -> %d", before, got)
	}

	updateFake(t, statePath, func(st *fakehc.State) { st.Terminals["t1"].Status = "working" })
	ev := w.nextEvent(t, 2*time.Second, func(ev Event) bool { return ev.Type == "status" && ev.Terminal == "t1" })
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
	w.nextSnapshot(t, 2*time.Second, func(terms []Terminal) bool { return hasTerminalStatus(terms, "t1", "done") })
	if got := readFake(t, statePath).SubscribeCount; got <= beforeMissed {
		t.Fatalf("missed did not resubscribe: count %d -> %d", beforeMissed, got)
	}

	// Event connection process exit -> reconnect with fresh snapshot.
	beforeDrop := readFake(t, statePath).SubscribeCount
	updateFake(t, statePath, func(st *fakehc.State) {
		st.Terminals["t1"].Status = "error"
		st.DropWatchers++
	})
	w.nextSnapshot(t, 3*time.Second, func(terms []Terminal) bool { return hasTerminalStatus(terms, "t1", "error") })
	if got := readFake(t, statePath).SubscribeCount; got <= beforeDrop {
		t.Fatalf("drop did not reconnect: count %d -> %d", beforeDrop, got)
	}

	// Sequence gap without missed marker -> resubscribe/snapshot reconcile.
	beforeGap := readFake(t, statePath).SubscribeCount
	updateFake(t, statePath, func(st *fakehc.State) {
		st.Terminals["t1"].Status = "blocked"
		st.SeqJump = 4
	})
	w.nextSnapshot(t, 3*time.Second, func(terms []Terminal) bool { return hasTerminalStatus(terms, "t1", "blocked") })
	if got := readFake(t, statePath).SubscribeCount; got <= beforeGap {
		t.Fatalf("seq gap did not resubscribe: count %d -> %d", beforeGap, got)
	}

	// Stop heartbeats -> watchdog timeout -> reconnect/resubscribe.
	beforeTimeout := readFake(t, statePath).SubscribeCount
	updateFake(t, statePath, func(st *fakehc.State) { st.StopHeartbeat = true })
	w.nextSnapshot(t, 3*time.Second, func(terms []Terminal) bool { return hasTerminalStatus(terms, "t1", "blocked") })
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

func TestRealHCEventFixturePayloads(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("testdata", "real_events.ndjson"))
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	counts := map[string]int{}
	var createdData json.RawMessage
	var finishedData json.RawMessage
	var statusSamples []json.RawMessage
	var sawNullStatus bool
	var sawActiveStatus bool
	var subscribeSnapshot SubscribeResult
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		if snap, done, snapErr := parseSubscribeLine([]byte(line)); snapErr == nil && done {
			subscribeSnapshot = snap
			continue
		}
		ev, ok, err := parseEventLine([]byte(line))
		if err != nil {
			t.Fatalf("parse fixture event line: %v (%s)", err, line)
		}
		if !ok {
			continue
		}
		counts[ev.Type]++
		if ev.Type == "created" && len(createdData) == 0 {
			createdData = ev.Data
		}
		if ev.Type == "finished" {
			finishedData = ev.Data
		}
		if ev.Type == "status" {
			statusSamples = append(statusSamples, ev.Data)
		}
	}
	if subscribeSnapshot.Seq == 0 {
		t.Fatal("fixture missing official subscribe result")
	}
	for _, want := range []string{"created", "status", "finished", "removed"} {
		if counts[want] == 0 {
			t.Fatalf("fixture missing %s event: %v", want, counts)
		}
	}
	for _, ignored := range []string{"title", "turn", "foreground"} {
		if handledEventType(ignored) {
			t.Fatalf("event type %s must be ignored", ignored)
		}
	}
	for _, handled := range []string{"status", "created", "finished", "removed"} {
		if !handledEventType(handled) {
			t.Fatalf("event type %s must be handled", handled)
		}
	}

	var created Terminal
	if err := json.Unmarshal(createdData, &created); err != nil {
		t.Fatalf("created data is not a Terminal: %v (%s)", err, createdData)
	}
	if created.Address == "" || created.Name == "" || created.State != "live" {
		t.Fatalf("created terminal payload = %+v", created)
	}
	var finished map[string]any
	if err := json.Unmarshal(finishedData, &finished); err != nil || finished["reason"] == nil {
		t.Fatalf("finished data = %s, err=%v", finishedData, err)
	}
	for _, raw := range statusSamples {
		var payload struct {
			Status   *Status `json:"status"`
			StatusMs uint64  `json:"status_ms"`
			Reported bool    `json:"reported"`
		}
		if err := json.Unmarshal(raw, &payload); err != nil {
			t.Fatalf("status data = %s, err=%v", raw, err)
		}
		if !payload.Reported {
			t.Fatalf("status event reported=false: %s", raw)
		}
		if payload.Status == nil {
			sawNullStatus = true
			continue
		}
		if _, ok := mapStatusForTest(payload.Status.State); !ok {
			t.Fatalf("status event state not one of five: %+v", payload.Status)
		}
		sawActiveStatus = true
	}
	if !sawNullStatus || !sawActiveStatus {
		t.Fatalf("fixture status samples missing active/null: active=%v null=%v", sawActiveStatus, sawNullStatus)
	}
}

func mapStatusForTest(state string) (string, bool) {
	switch state {
	case "idle", "working", "done", "blocked", "error":
		return state, true
	default:
		return "", false
	}
}
