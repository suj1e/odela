package session_test

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/harness/fake"
	"github.com/suj1e/odela/apps/core/internal/protocol"
	"github.com/suj1e/odela/apps/core/internal/session"
)

const waitTimeout = 3 * time.Second

func newManager(t *testing.T, stateDir string) *session.Manager {
	t.Helper()
	registry := harness.NewRegistry()
	if err := registry.Register(fake.New()); err != nil {
		t.Fatalf("register fake: %v", err)
	}
	manager, err := session.NewManager(registry, session.Options{StateDir: stateDir})
	if err != nil {
		t.Fatalf("new manager: %v", err)
	}
	t.Cleanup(func() { manager.Close() })
	return manager
}

func openFake(t *testing.T, manager *session.Manager, cwd string) protocol.Session {
	t.Helper()
	record, err := manager.Open(context.Background(), protocol.CommandSessionOpen{
		Id:              "open-1",
		ProtocolVersion: protocol.V1,
		HarnessId:       fake.ID,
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
		Text:            "hello fake",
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
// the fake turn can finish.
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

func TestFakeTurnEventOrder(t *testing.T) {
	manager := newManager(t, t.TempDir())
	record := openFake(t, manager, t.TempDir())

	events, cancel, err := manager.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	defer cancel()

	prompt(t, manager, record.Id, "prompt-1")
	collected := drainTurn(t, manager, record.Id, events)

	want := []string{
		"turn.started",
		"message.delta",
		"message.delta",
		"message.completed",
		"tool.started",
		"tool.updated",
		"tool.completed",
		"ui.requested",
		"ui.resolved",
		"turn.settled",
		"session.settled",
	}
	got := typesOf(t, collected)
	if len(got) != len(want) {
		t.Fatalf("event count = %d (%v), want %d", len(got), got, len(want))
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("event %d = %q, want %q (all: %v)", i, got[i], want[i], got)
		}
	}
	for i := 1; i < len(collected); i++ {
		if prev, next := eventSeq(t, collected[i-1]), eventSeq(t, collected[i]); next != prev+1 {
			t.Fatalf("seq not monotonic at %d: %d -> %d", i, prev, next)
		}
	}
}

func TestSnapshotAfterDisconnectHasAllEvents(t *testing.T) {
	manager := newManager(t, t.TempDir())
	record := openFake(t, manager, t.TempDir())

	events, cancel, err := manager.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	prompt(t, manager, record.Id, "prompt-1")
	first := drainTurn(t, manager, record.Id, events)
	cancel() // client disconnects

	afterFirst, ok := manager.Snapshot(record.Id)
	if !ok {
		t.Fatal("snapshot missing after first turn")
	}
	if afterFirst.Seq != eventSeq(t, first[len(first)-1]) {
		t.Fatalf("snapshot seq = %d, last event seq = %d", afterFirst.Seq, eventSeq(t, first[len(first)-1]))
	}
	if afterFirst.Session.LastSeq != afterFirst.Seq {
		t.Fatalf("record lastSeq = %d, snapshot seq = %d", afterFirst.Session.LastSeq, afterFirst.Seq)
	}

	// Second turn runs with no subscriber.
	prompt(t, manager, record.Id, "prompt-2")
	waitFor(t, func() bool {
		snapshot, ok := manager.Snapshot(record.Id)
		return ok && len(snapshot.UiRequests) > 0
	})
	pending, _ := manager.Snapshot(record.Id)
	respond(t, manager, record.Id, pending.UiRequests[0].Id, "response-2")
	waitFor(t, func() bool {
		snapshot, ok := manager.Snapshot(record.Id)
		return ok && snapshot.Session.Status == protocol.SessionStatusIdle && len(snapshot.Messages) == 2
	})

	snapshot, ok := manager.Snapshot(record.Id)
	if !ok {
		t.Fatal("snapshot missing after second turn")
	}
	if snapshot.Seq <= afterFirst.Seq {
		t.Fatalf("snapshot seq did not advance: %d -> %d", afterFirst.Seq, snapshot.Seq)
	}
	if snapshot.Session.LastSeq != snapshot.Seq {
		t.Fatalf("lastSeq = %d, snapshot seq = %d", snapshot.Session.LastSeq, snapshot.Seq)
	}
	if len(snapshot.Messages) != 2 {
		t.Fatalf("messages = %d, want 2", len(snapshot.Messages))
	}
	if len(snapshot.Tools) != 2 {
		t.Fatalf("tools = %d, want 2 (one per turn)", len(snapshot.Tools))
	}
	if len(snapshot.UiRequests) != 0 {
		t.Fatalf("pending UI requests = %d, want 0", len(snapshot.UiRequests))
	}

	// Reconnect replays the missed turn in seq order.
	replayed, stop, err := manager.Subscribe(record.Id, afterFirst.Seq)
	if err != nil {
		t.Fatalf("resubscribe: %v", err)
	}
	defer stop()
	second := drainTurn(t, manager, record.Id, replayed)
	if got := eventSeq(t, second[0]); got != afterFirst.Seq+1 {
		t.Fatalf("replay starts at seq %d, want %d", got, afterFirst.Seq+1)
	}
}

func TestAbortSettlesTurnAndSession(t *testing.T) {
	manager := newManager(t, t.TempDir())
	record := openFake(t, manager, t.TempDir())

	events, cancel, err := manager.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	defer cancel()

	prompt(t, manager, record.Id, "prompt-1")
	for {
		select {
		case event := <-events:
			if eventType(t, event) == string(protocol.EventTypeUiRequested) {
				if err := manager.Abort(context.Background(), protocol.CommandAbort{
					Id:              "abort-1",
					ProtocolVersion: protocol.V1,
					SessionId:       record.Id,
				}); err != nil {
					t.Fatalf("abort: %v", err)
				}
				goto awaitSettle
			}
		case <-time.After(waitTimeout):
			t.Fatal("timed out waiting for ui.requested")
		}
	}

awaitSettle:
	rest := drainUntilSettled(t, manager, record.Id, events)
	last := rest[len(rest)-1]
	turnSettled, err := rest[len(rest)-2].AsEventTurnSettled()
	if err != nil {
		t.Fatalf("decode turn.settled: %v", err)
	}
	if turnSettled.Status != protocol.TurnStatusAborted {
		t.Fatalf("turn status = %q, want aborted", turnSettled.Status)
	}
	if got := eventType(t, last); got != string(protocol.EventTypeSessionSettled) {
		t.Fatalf("last event = %q, want session.settled", got)
	}
}

func drainUntilSettled(t *testing.T, manager *session.Manager, sessionID string, events <-chan protocol.Event) []protocol.Event {
	t.Helper()
	collected := make([]protocol.Event, 0, 4)
	deadline := time.After(waitTimeout)
	for {
		select {
		case event, ok := <-events:
			if !ok {
				t.Fatal("event stream closed")
			}
			collected = append(collected, event)
			if eventType(t, event) == string(protocol.EventTypeSessionSettled) {
				return collected
			}
		case <-deadline:
			t.Fatalf("timed out waiting for settle; got %v", typesOf(t, collected))
		}
	}
}

func TestManagerRestartResumesFakeNativeFile(t *testing.T) {
	stateDir := t.TempDir()
	cwd := t.TempDir()

	first := newManager(t, stateDir)
	record := openFake(t, first, cwd)
	if record.NativeSessionFile == nil {
		t.Fatal("fake session has no native session file")
	}
	events, cancel, err := first.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	prompt(t, first, record.Id, "prompt-1")
	drainTurn(t, first, record.Id, events)
	cancel()
	before, _ := first.Snapshot(record.Id)
	if err := first.Close(); err != nil {
		t.Fatalf("close first manager: %v", err)
	}

	second := newManager(t, stateDir)
	listed := second.List(nil)
	if len(listed) != 1 || listed[0].Id != record.Id {
		t.Fatalf("restarted manager sessions = %+v, want %s", listed, record.Id)
	}
	native := *record.NativeSessionFile
	resumed, err := second.Open(context.Background(), protocol.CommandSessionOpen{
		Id:              "resume-1",
		ProtocolVersion: protocol.V1,
		HarnessId:       fake.ID,
		Cwd:             cwd,
		SessionFile:     &native,
	})
	if err != nil {
		t.Fatalf("resume: %v", err)
	}
	if resumed.Id != record.Id {
		t.Fatalf("resumed id = %s, want %s", resumed.Id, record.Id)
	}
	snapshot, _ := second.Snapshot(record.Id)
	if len(snapshot.Messages) != 1 {
		t.Fatalf("resumed messages = %d, want 1", len(snapshot.Messages))
	}
	if snapshot.Seq != before.Seq {
		t.Fatalf("resumed seq = %d, want %d", snapshot.Seq, before.Seq)
	}

	events2, cancel2, err := second.Subscribe(record.Id, snapshot.Seq)
	if err != nil {
		t.Fatalf("subscribe resumed: %v", err)
	}
	defer cancel2()
	prompt(t, second, record.Id, "prompt-2")
	secondTurn := drainTurn(t, second, record.Id, events2)
	if got := eventSeq(t, secondTurn[0]); got != snapshot.Seq+1 {
		t.Fatalf("first resumed event seq = %d, want %d", got, snapshot.Seq+1)
	}
	after, _ := second.Snapshot(record.Id)
	if len(after.Messages) != 2 {
		t.Fatalf("messages after resume = %d, want 2", len(after.Messages))
	}
	if after.Session.LastSeq != after.Seq {
		t.Fatalf("lastSeq = %d, seq = %d", after.Session.LastSeq, after.Seq)
	}
}

func waitFor(t *testing.T, condition func() bool) {
	t.Helper()
	deadline := time.Now().Add(waitTimeout)
	for time.Now().Before(deadline) {
		if condition() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("condition not met before timeout")
}

func TestRestartSnapshotFromTranscriptCache(t *testing.T) {
	stateDir := t.TempDir()
	first := newManager(t, stateDir)
	record := openFake(t, first, t.TempDir())

	events, cancel, err := first.Subscribe(record.Id, 0)
	if err != nil {
		t.Fatalf("subscribe: %v", err)
	}
	prompt(t, first, record.Id, "prompt-1")
	drainTurn(t, first, record.Id, events)
	cancel()
	before, ok := first.Snapshot(record.Id)
	if !ok {
		t.Fatal("snapshot missing before restart")
	}
	if err := first.Close(); err != nil {
		t.Fatalf("close first manager: %v", err)
	}

	// The cache, not the native file, must make the restarted snapshot whole.
	if record.NativeSessionFile != nil {
		if err := os.Remove(*record.NativeSessionFile); err != nil && !os.IsNotExist(err) {
			t.Fatalf("remove native session file: %v", err)
		}
	}

	second := newManager(t, stateDir)
	after, ok := second.Snapshot(record.Id)
	if !ok {
		t.Fatal("snapshot missing after restart")
	}
	if after.Session.Status != protocol.SessionStatusDisconnected {
		t.Fatalf("restored status = %q, want disconnected", after.Session.Status)
	}
	if len(after.Messages) != len(before.Messages) || len(after.Messages) == 0 {
		t.Fatalf("restored messages = %d, want %d", len(after.Messages), len(before.Messages))
	}
	if len(after.Tools) != len(before.Tools) || len(after.Tools) == 0 {
		t.Fatalf("restored tools = %d, want %d", len(after.Tools), len(before.Tools))
	}
	if after.Seq != before.Seq || after.Session.LastSeq != after.Seq {
		t.Fatalf("restored seq = %d / lastSeq %d, want %d", after.Seq, after.Session.LastSeq, before.Seq)
	}
	if len(after.UiRequests) != 0 {
		t.Fatalf("restored pending UI = %d, want 0", len(after.UiRequests))
	}

	path := filepath.Join(stateDir, "transcripts", record.Id+".json")
	info, err := os.Stat(path)
	if err != nil {
		t.Fatalf("stat transcript: %v", err)
	}
	if mode := info.Mode().Perm(); mode != 0o600 {
		t.Fatalf("transcript mode = %o, want 600", mode)
	}
}
