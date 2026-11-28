package pi

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

type treeCall struct {
	tree protocol.SessionTree
	err  error
}

func startEntries(t *testing.T, process *Process, since string) <-chan treeCall {
	t.Helper()
	done := make(chan treeCall, 1)
	go func() {
		tree, err := process.SessionEntries(context.Background(), since)
		done <- treeCall{tree: tree, err: err}
	}()
	return done
}

func startTree(t *testing.T, process *Process) <-chan treeCall {
	t.Helper()
	done := make(chan treeCall, 1)
	go func() {
		tree, err := process.SessionTree(context.Background())
		done <- treeCall{tree: tree, err: err}
	}()
	return done
}

func awaitTreeCall(t *testing.T, done <-chan treeCall) treeCall {
	t.Helper()
	select {
	case call := <-done:
		return call
	case <-time.After(3 * time.Second):
		t.Fatal("session tree call timed out")
		return treeCall{}
	}
}

func startFork(t *testing.T, process *Process, entryID string) <-chan error {
	t.Helper()
	done := make(chan error, 1)
	go func() {
		done <- process.SessionFork(context.Background(), entryID)
	}()
	return done
}

func awaitFork(t *testing.T, done <-chan error) error {
	t.Helper()
	select {
	case err := <-done:
		return err
	case <-time.After(3 * time.Second):
		t.Fatal("session fork timed out")
		return nil
	}
}

func TestSessionEntriesMapsPiEntries(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startEntries(t, process, "user-1")
	request := waitOutboundFrame(t, collector, "get_entries")
	if request["since"] != "user-1" {
		t.Fatalf("get_entries since = %v", request["since"])
	}
	id, _ := request["id"].(string)
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"get_entries","success":true,"data":{`+
		`"entries":[`+
		`{"type":"message","id":"user-1","parentId":null,"timestamp":"2026-11-23T10:00:00.000Z","message":{"role":"user","content":"Hello tree"}},`+
		`{"type":"message","id":"asst-1","parentId":"user-1","timestamp":"2026-11-23T10:00:01.000Z","message":{"role":"assistant","content":[{"type":"thinking","thinking":"hidden"},{"type":"text","text":"Answer text"}]}},`+
		`{"type":"custom","id":"custom-1","parentId":"asst-1","timestamp":"2026-11-23T10:00:02Z","customType":"demo","data":{}},`+
		`{"type":"label","id":"label-1","parentId":"custom-1","timestamp":"2026-11-23T10:00:03Z","targetId":"asst-1","label":"checkpoint"}`+
		`],"leafId":"label-1"}}`, id))

	call := awaitTreeCall(t, done)
	if call.err != nil {
		t.Fatal(call.err)
	}
	tree := call.tree
	if tree.LeafId == nil || *tree.LeafId != "label-1" {
		t.Fatalf("leafId = %v", tree.LeafId)
	}
	if len(tree.Entries) != 4 {
		t.Fatalf("entries = %+v", tree.Entries)
	}
	first := tree.Entries[0]
	if first.Id != "user-1" || first.ParentId != nil || first.Kind != "message" || first.Text == nil || *first.Text != "Hello tree" {
		t.Fatalf("first entry = %+v", first)
	}
	if first.Timestamp == nil || !first.Timestamp.Equal(time.Date(2026, 11, 23, 10, 0, 0, 0, time.UTC)) {
		t.Fatalf("first timestamp = %v", first.Timestamp)
	}
	second := tree.Entries[1]
	if second.ParentId == nil || *second.ParentId != "user-1" || second.Text == nil || *second.Text != "Answer text" {
		t.Fatalf("second entry = %+v", second)
	}
	if second.Label == nil || *second.Label != "checkpoint" {
		t.Fatalf("label entry did not apply: %+v", second)
	}
	labelEntry := tree.Entries[3]
	if labelEntry.Kind != "label" || labelEntry.Label == nil || *labelEntry.Label != "checkpoint" {
		t.Fatalf("label entry = %+v", labelEntry)
	}
}

func TestSessionEntriesReportsFailure(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startEntries(t, process, "missing")
	request := waitOutboundFrame(t, collector, "get_entries")
	id, _ := request["id"].(string)
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"get_entries","success":false,"error":"unknown since cursor"}`, id))

	call := awaitTreeCall(t, done)
	if call.err == nil {
		t.Fatal("failed get_entries returned no error")
	}
	if len(drain(process)) != 0 {
		t.Fatalf("tree failure emitted events: %v", drain(process))
	}
}

func TestSessionTreeFlattensNestedNodes(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startTree(t, process)
	request := waitOutboundFrame(t, collector, "get_tree")
	id, _ := request["id"].(string)
	label := "root-label"
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"get_tree","success":true,"data":{`+
		`"tree":[`+
		`{"entry":{"type":"message","id":"root","parentId":null,"timestamp":"2026-11-23T10:00:00Z","message":{"role":"user","content":"Root"}},"label":%q,"children":[`+
		`{"entry":{"type":"message","id":"child","parentId":"root","timestamp":"2026-11-23T10:00:01Z","message":{"role":"assistant","content":"Child"}},"children":[]}`+
		`]},`+
		`{"entry":{"type":"compaction","id":"orphan","parentId":null,"timestamp":"2026-11-23T10:00:02Z","summary":"Compacted history"},"children":[]}`+
		`],"leafId":"child"}}`, id, label))

	call := awaitTreeCall(t, done)
	if call.err != nil {
		t.Fatal(call.err)
	}
	tree := call.tree
	if tree.LeafId == nil || *tree.LeafId != "child" {
		t.Fatalf("leafId = %v", tree.LeafId)
	}
	if len(tree.Entries) != 3 {
		t.Fatalf("entries = %+v", tree.Entries)
	}
	if tree.Entries[0].Id != "root" || tree.Entries[0].Label == nil || *tree.Entries[0].Label != "root-label" {
		t.Fatalf("root = %+v", tree.Entries[0])
	}
	if tree.Entries[1].ParentId == nil || *tree.Entries[1].ParentId != "root" {
		t.Fatalf("child = %+v", tree.Entries[1])
	}
	if tree.Entries[2].Kind != "compaction" || tree.Entries[2].Text == nil || *tree.Entries[2].Text != "Compacted history" {
		t.Fatalf("compaction = %+v", tree.Entries[2])
	}
}

func TestSessionTreeReportsFailure(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startTree(t, process)
	request := waitOutboundFrame(t, collector, "get_tree")
	id, _ := request["id"].(string)
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"get_tree","success":false,"error":{"message":"tree unavailable"}}`, id))

	call := awaitTreeCall(t, done)
	if call.err == nil {
		t.Fatal("failed get_tree returned no error")
	}
	if len(drain(process)) != 0 {
		t.Fatalf("tree failure emitted events: %v", drain(process))
	}
}

func TestSessionForkUsesEntryAndClone(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startFork(t, process, "entry-7")
	request := waitOutboundFrame(t, collector, "fork")
	if request["entryId"] != "entry-7" {
		t.Fatalf("fork entryId = %v", request["entryId"])
	}
	id, _ := request["id"].(string)
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"fork","success":true,"data":{"text":"original","cancelled":false}}`, id))
	state := waitOutboundFrame(t, collector, "get_state")
	stateID, _ := state["id"].(string)
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"get_state","success":true,"data":{"sessionFile":"/tmp/forked.jsonl","sessionId":"forked"}}`, stateID))
	if err := awaitFork(t, done); err != nil {
		t.Fatalf("fork: %v", err)
	}
	if got := process.NativeSessionFile(); got != "/tmp/forked.jsonl" {
		t.Fatalf("forked native file = %q", got)
	}

	done = startFork(t, process, "")
	request = waitOutboundFrame(t, collector, "clone")
	id, _ = request["id"].(string)
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"clone","success":true,"data":{"cancelled":false}}`, id))
	state = waitOutboundFrameExcept(t, collector, "get_state", stateID)
	stateID, _ = state["id"].(string)
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"get_state","success":true,"data":{"sessionFile":"/tmp/cloned.jsonl","sessionId":"cloned"}}`, stateID))
	if err := awaitFork(t, done); err != nil {
		t.Fatalf("clone: %v", err)
	}
	if got := process.NativeSessionFile(); got != "/tmp/cloned.jsonl" {
		t.Fatalf("cloned native file = %q", got)
	}
}

func TestSessionForkReportsCancelledAndFailure(t *testing.T) {
	process, collector := newWritableProcess(t)
	done := startFork(t, process, "entry-7")
	request := waitOutboundFrame(t, collector, "fork")
	id, _ := request["id"].(string)
	feed(t, process, fmt.Sprintf(`{"id":%q,"type":"response","command":"fork","success":true,"data":{"cancelled":true}}`, id))
	if err := awaitFork(t, done); err == nil {
		t.Fatal("cancelled fork returned no error")
	}

	rejected, rejectedCollector := newWritableProcess(t)
	done = startFork(t, rejected, "entry-8")
	request = waitOutboundFrame(t, rejectedCollector, "fork")
	id, _ = request["id"].(string)
	feed(t, rejected, fmt.Sprintf(`{"id":%q,"type":"response","command":"fork","success":false,"error":"entry not on active branch"}`, id))
	if err := awaitFork(t, done); err == nil {
		t.Fatal("rejected fork returned no error")
	}
}

func TestSessionTreeUnsupportedOperations(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	if err := process.SessionBranch(context.Background(), "entry-1"); !errors.Is(err, ErrUnsupportedCommand) {
		t.Fatalf("branch error = %v", err)
	}
	if err := process.SessionNavigate(context.Background(), "entry-1", true, ""); !errors.Is(err, ErrUnsupportedCommand) {
		t.Fatalf("navigate error = %v", err)
	}
	if err := process.SessionLabel(context.Background(), "entry-1", "label"); !errors.Is(err, ErrUnsupportedCommand) {
		t.Fatalf("label error = %v", err)
	}
}

func waitOutboundFrameExcept(t *testing.T, collector *writeCollector, typ, exceptID string) map[string]interface{} {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		for _, frame := range collector.frames(t) {
			id, _ := frame["id"].(string)
			if frame["type"] == typ && id != exceptID {
				return frame
			}
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatalf("timed out waiting for another outbound %s frame", typ)
	return nil
}

func TestCapabilitiesAdvertiseSessionTreeAndForkOnly(t *testing.T) {
	capabilities := New(Config{}).Capabilities()
	if !capabilities.SessionTree || !capabilities.Fork {
		t.Fatalf("session tree capabilities = %+v", capabilities)
	}
	if capabilities.Branch {
		t.Fatal("Pi has no branch RPC and must not advertise Branch")
	}
	if !capabilities.Steer || !capabilities.FollowUp || !capabilities.QueueClear {
		t.Fatalf("queue capabilities = %+v", capabilities)
	}
	if capabilities.QueueRemove || capabilities.QueuePromote {
		t.Fatal("Pi must not advertise per-message queue editing")
	}
}
