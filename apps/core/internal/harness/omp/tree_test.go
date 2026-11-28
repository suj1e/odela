package omp

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

type treeCall struct {
	tree protocol.SessionTree
	err  error
}

func startSessionEntries(t *testing.T, process *Process, since string) <-chan treeCall {
	t.Helper()
	done := make(chan treeCall, 1)
	go func() {
		tree, err := process.SessionEntries(context.Background(), since)
		done <- treeCall{tree: tree, err: err}
	}()
	return done
}

func startSessionTree(t *testing.T, process *Process) <-chan treeCall {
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

func startTreeMutation(t *testing.T, call func() error) <-chan error {
	t.Helper()
	done := make(chan error, 1)
	go func() { done <- call() }()
	return done
}

func awaitTreeMutation(t *testing.T, done <-chan error) error {
	t.Helper()
	select {
	case err := <-done:
		return err
	case <-time.After(3 * time.Second):
		t.Fatal("session tree mutation timed out")
		return nil
	}
}

func assertNoEvent(t *testing.T, process *Process) {
	t.Helper()
	select {
	case event := <-process.Events():
		disc, _ := event.Discriminator()
		t.Fatalf("unexpected event %q", disc)
	case <-time.After(50 * time.Millisecond):
	}
}

func TestSessionEntriesMapsOMPEntries(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-page.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	done := startSessionEntries(t, process, "entry-5")
	request := waitFrameType(t, outbound, "get_entries")
	if request["since"] != "entry-5" {
		t.Fatalf("get_entries since = %v", request["since"])
	}
	id, _ := request["id"].(string)
	if id == "" {
		t.Fatal("get_entries request has no id")
	}
	payload := fmt.Sprintf(`{"id":%q,"type":"response","command":"get_entries","success":true,"data":{`+
		`"entries":[`+
		`{"type":"message","id":"entry-5","parentId":null,"timestamp":"2026-11-21T05:34:56.005Z","message":{"role":"user","content":[{"type":"text","text":"Hello tree"}]}},`+
		`{"type":"custom","customType":"system-prompt-digest","data":"abc","id":"entry-6","parentId":"entry-5","timestamp":"2026-11-21T05:34:58.822Z"},`+
		`{"type":"label","targetId":"entry-5","label":"checkpoint","id":"entry-7","parentId":"entry-6","timestamp":"2026-11-21T05:35:00Z"},`+
		`{"type":"message","id":"entry-8","parentId":"entry-7","timestamp":"2026-11-21T05:35:02.048Z","message":{"role":"assistant","content":[{"type":"thinking","thinking":"hidden"},{"type":"text","text":"Answer text"}]}}`+
		`],"leafId":"entry-8"}}`, id)
	feedLine(t, input, payload)

	call := awaitTreeCall(t, done)
	if call.err != nil {
		t.Fatal(call.err)
	}
	tree := call.tree
	if tree.LeafId == nil || *tree.LeafId != "entry-8" {
		t.Fatalf("leafId = %v", tree.LeafId)
	}
	if len(tree.Entries) != 4 {
		t.Fatalf("entries = %+v", tree.Entries)
	}
	first := tree.Entries[0]
	if first.Id != "entry-5" || first.ParentId != nil || first.Kind != "message" {
		t.Fatalf("first entry = %+v", first)
	}
	if first.Text == nil || *first.Text != "Hello tree" {
		t.Fatalf("first text = %v", first.Text)
	}
	if first.Label == nil || *first.Label != "checkpoint" {
		t.Fatalf("label entry did not apply: %+v", first)
	}
	if first.Timestamp == nil || !first.Timestamp.Equal(time.Date(2026, 11, 21, 5, 34, 56, 5_000_000, time.UTC)) {
		t.Fatalf("first timestamp = %v", first.Timestamp)
	}
	second := tree.Entries[1]
	if second.Kind != "custom" || second.ParentId == nil || *second.ParentId != "entry-5" || second.Text != nil {
		t.Fatalf("custom entry = %+v", second)
	}
	labelEntry := tree.Entries[2]
	if labelEntry.Kind != "label" || labelEntry.Label == nil || *labelEntry.Label != "checkpoint" {
		t.Fatalf("label entry = %+v", labelEntry)
	}
	last := tree.Entries[3]
	if last.ParentId == nil || *last.ParentId != "entry-7" || last.Text == nil || *last.Text != "Answer text" {
		t.Fatalf("assistant entry = %+v", last)
	}
}

func TestSessionTreeFlattensOMPNodes(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-page.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	done := startSessionTree(t, process)
	request := waitFrameType(t, outbound, "get_tree")
	id, _ := request["id"].(string)
	payload := fmt.Sprintf(`{"id":%q,"type":"response","command":"get_tree","success":true,"data":{`+
		`"tree":[`+
		`{"entry":{"type":"message","id":"root","parentId":null,"timestamp":"2026-11-21T05:34:56Z","message":{"role":"user","content":[{"type":"text","text":"Root"}]}},"label":"root-label","children":[`+
		`{"entry":{"type":"message","id":"child","parentId":"root","timestamp":"2026-11-21T05:34:57Z","message":{"role":"assistant","content":[{"type":"text","text":"Child"}]}},"children":[]}`+
		`]},`+
		`{"entry":{"type":"compaction","id":"orphan","parentId":null,"timestamp":"2026-11-21T05:34:58Z","summary":"Compacted history"},"children":[]}`+
		`],"leafId":"child"}}`, id)
	feedLine(t, input, payload)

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

func TestSessionBranchAndFork(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-page.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	done := startTreeMutation(t, func() error {
		return process.SessionBranch(context.Background(), "entry-7")
	})
	request := waitFrameType(t, outbound, "branch")
	if request["entryId"] != "entry-7" {
		t.Fatalf("branch entryId = %v", request["entryId"])
	}
	id, _ := request["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"branch","success":true,"data":{"text":"original","cancelled":false}}`, id))
	if err := awaitTreeMutation(t, done); err != nil {
		t.Fatalf("branch: %v", err)
	}

	done = startTreeMutation(t, func() error {
		return process.SessionFork(context.Background(), "entry-7")
	})
	request = waitFrameType(t, outbound, "fork")
	if request["entryId"] != "entry-7" {
		t.Fatalf("fork entryId = %v", request["entryId"])
	}
	id, _ = request["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"fork","success":true,"data":{"text":"original","cancelled":false}}`, id))
	if err := awaitTreeMutation(t, done); err != nil {
		t.Fatalf("fork: %v", err)
	}

	done = startTreeMutation(t, func() error {
		return process.SessionFork(context.Background(), "")
	})
	request = waitFrameType(t, outbound, "fork")
	if _, present := request["entryId"]; present {
		t.Fatalf("whole-session fork sent entryId = %v", request["entryId"])
	}
	id, _ = request["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"fork","success":true,"data":{"cancelled":false}}`, id))
	if err := awaitTreeMutation(t, done); err != nil {
		t.Fatalf("whole-session fork: %v", err)
	}
}

func TestSessionForkCancelledAndRejected(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-page.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	done := startTreeMutation(t, func() error {
		return process.SessionFork(context.Background(), "entry-7")
	})
	request := waitFrameType(t, outbound, "fork")
	id, _ := request["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"fork","success":true,"data":{"cancelled":true}}`, id))
	if err := awaitTreeMutation(t, done); err == nil {
		t.Fatal("cancelled fork returned no error")
	}

	done = startTreeMutation(t, func() error {
		return process.SessionFork(context.Background(), "entry-8")
	})
	request = waitFrameType(t, outbound, "fork")
	id, _ = request["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"fork","success":false,"error":"entry not on active branch"}`, id))
	if err := awaitTreeMutation(t, done); err == nil {
		t.Fatal("rejected fork returned no error")
	}
}

func TestSessionNavigateSendsSummarizeAndInstructions(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-page.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	done := startTreeMutation(t, func() error {
		return process.SessionNavigate(context.Background(), "entry-5", true, "focus on the tree")
	})
	request := waitFrameType(t, outbound, "navigate_tree")
	if request["entryId"] != "entry-5" || request["summarize"] != true {
		t.Fatalf("navigate request = %v", request)
	}
	if request["customInstructions"] != "focus on the tree" {
		t.Fatalf("navigate instructions = %v", request["customInstructions"])
	}
	id, _ := request["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"navigate_tree","success":true,"data":{"cancelled":false}}`, id))
	if err := awaitTreeMutation(t, done); err != nil {
		t.Fatalf("navigate: %v", err)
	}

	done = startTreeMutation(t, func() error {
		return process.SessionNavigate(context.Background(), "entry-7", false, "")
	})
	request = waitFrameType(t, outbound, "navigate_tree")
	if _, present := request["summarize"]; present {
		t.Fatalf("navigate without summarize sent summarize = %v", request["summarize"])
	}
	if _, present := request["customInstructions"]; present {
		t.Fatalf("navigate without instructions sent customInstructions = %v", request["customInstructions"])
	}
	id, _ = request["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"navigate_tree","success":true,"data":{"cancelled":false}}`, id))
	if err := awaitTreeMutation(t, done); err != nil {
		t.Fatalf("plain navigate: %v", err)
	}
}

func TestSessionNavigateAbortedIsAnError(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-page.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	done := startTreeMutation(t, func() error {
		return process.SessionNavigate(context.Background(), "entry-5", true, "")
	})
	request := waitFrameType(t, outbound, "navigate_tree")
	id, _ := request["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"navigate_tree","success":true,"data":{"cancelled":true,"aborted":true}}`, id))
	if err := awaitTreeMutation(t, done); err == nil {
		t.Fatal("aborted navigate returned no error")
	}
}

func TestSessionLabelSetsAndClears(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-page.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	done := startTreeMutation(t, func() error {
		return process.SessionLabel(context.Background(), "entry-5", "checkpoint")
	})
	request := waitFrameType(t, outbound, "set_label")
	if request["entryId"] != "entry-5" || request["label"] != "checkpoint" {
		t.Fatalf("set_label request = %v", request)
	}
	id, _ := request["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"set_label","success":true}`, id))
	if err := awaitTreeMutation(t, done); err != nil {
		t.Fatalf("label: %v", err)
	}

	done = startTreeMutation(t, func() error {
		return process.SessionLabel(context.Background(), "entry-5", "")
	})
	request = waitFrameType(t, outbound, "set_label")
	if _, present := request["label"]; present {
		t.Fatalf("clearing label sent label = %v", request["label"])
	}
	id, _ = request["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"set_label","success":true}`, id))
	if err := awaitTreeMutation(t, done); err != nil {
		t.Fatalf("clear label: %v", err)
	}
}

func TestSessionTreeFailuresReturnErrors(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-page.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	done := startSessionEntries(t, process, "missing")
	request := waitFrameType(t, outbound, "get_entries")
	id, _ := request["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"get_entries","success":false,"error":"Unknown entries cursor: missing"}`, id))
	call := awaitTreeCall(t, done)
	if call.err == nil {
		t.Fatal("failed get_entries returned no error")
	}
	assertNoEvent(t, process)

	done = startSessionTree(t, process)
	request = waitFrameType(t, outbound, "get_tree")
	id, _ = request["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"get_tree","success":false,"error":{"message":"tree unavailable"}}`, id))
	call = awaitTreeCall(t, done)
	if call.err == nil {
		t.Fatal("failed get_tree returned no error")
	}
	assertNoEvent(t, process)
}

func TestSessionTreeCapabilities(t *testing.T) {
	capabilities := New(Config{}).Capabilities()
	if !capabilities.SessionTree || !capabilities.Branch || !capabilities.Fork {
		t.Fatalf("session tree capabilities = %+v", capabilities)
	}
	if !capabilities.Steer || !capabilities.FollowUp || !capabilities.QueueRemove || !capabilities.QueuePromote || !capabilities.QueueClear {
		t.Fatalf("queue capabilities = %+v", capabilities)
	}
}
