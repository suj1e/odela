package chat

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

type treeCall struct {
	op        string
	entryID   string
	label     string
	summarize bool
}

// treeTestClient records session tree commands and answers from mutable fake
// state, so each UI action can be observed without a socket.
type treeTestClient struct {
	captureClient

	mu      sync.Mutex
	tree    protocol.SessionTree
	calls   []treeCall
	loadErr error
	actErr  error
}

func (c *treeTestClient) SessionTree(context.Context) (protocol.SessionTree, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.loadErr != nil {
		return protocol.SessionTree{}, c.loadErr
	}
	tree := protocol.SessionTree{Entries: append([]protocol.SessionEntry(nil), c.tree.Entries...)}
	if c.tree.LeafId != nil {
		leaf := *c.tree.LeafId
		tree.LeafId = &leaf
	}
	return tree, nil
}

func (c *treeTestClient) SessionBranch(_ context.Context, entryID string) error {
	return c.record(treeCall{op: "branch", entryID: entryID})
}

func (c *treeTestClient) SessionFork(_ context.Context, entryID string) error {
	return c.record(treeCall{op: "fork", entryID: entryID})
}

func (c *treeTestClient) SessionNavigate(_ context.Context, entryID string, summarize bool, _ string) error {
	return c.record(treeCall{op: "navigate", entryID: entryID, summarize: summarize})
}

func (c *treeTestClient) SessionLabel(_ context.Context, entryID, label string) error {
	return c.record(treeCall{op: "label", entryID: entryID, label: label})
}

func (c *treeTestClient) record(call treeCall) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.calls = append(c.calls, call)
	if c.actErr != nil {
		return c.actErr
	}
	switch call.op {
	case "branch", "navigate":
		leaf := call.entryID
		c.tree.LeafId = &leaf
	case "label":
		for i := range c.tree.Entries {
			if c.tree.Entries[i].Id != call.entryID {
				continue
			}
			if call.label == "" {
				c.tree.Entries[i].Label = nil
			} else {
				value := call.label
				c.tree.Entries[i].Label = &value
			}
		}
	}
	return nil
}

func (c *treeTestClient) callCount() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return len(c.calls)
}

func (c *treeTestClient) callAt(t *testing.T, index int) treeCall {
	t.Helper()
	c.mu.Lock()
	defer c.mu.Unlock()
	if index >= len(c.calls) {
		t.Fatalf("tree call %d of %d missing", index, len(c.calls))
	}
	return c.calls[index]
}

func treeFixture() protocol.SessionTree {
	userText := "实现会话树"
	assistantText := "开始实现"
	label := "方案"
	leaf := "e2"
	return protocol.SessionTree{
		Entries: []protocol.SessionEntry{
			{Id: "e1", Kind: "user", Text: &userText},
			{Id: "e2", Kind: "assistant", Text: &assistantText, Label: &label, ParentId: new("e1")},
		},
		LeafId: &leaf,
	}
}

func waitTree(t *testing.T, what string, fn func() bool) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		if fn() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", what)
}

func waitTreeLoaded(t *testing.T, pane *Pane) {
	t.Helper()
	waitTree(t, "session tree load", func() bool {
		pane.mu.Lock()
		defer pane.mu.Unlock()
		return pane.treeLoaded && !pane.treeLoading
	})
}

func openTree(t *testing.T, tt *ui.Tester, pane *Pane) {
	t.Helper()
	tt.Frame()
	openMore(t, tt)
	if err := tt.Click("Session tree"); err != nil {
		t.Fatalf("open session tree: %v", err)
	}
	tt.Frame()
	waitTreeLoaded(t, pane)
	tt.Frame()
}

func TestSessionTreeLoadsAndShowsEntries(t *testing.T) {
	core := &treeTestClient{tree: treeFixture()}
	pane := New(core, "session-1")
	defer pane.Close()
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)

	openTree(t, tt, pane)
	for _, want := range []string{"会话树", "当前叶子：方案", "user", "assistant", "实现会话树", "开始实现", "当前"} {
		if !tt.HasText(want) {
			t.Fatalf("tree texts %q missing %q", tt.Texts(), want)
		}
	}
	pane.mu.Lock()
	selected := pane.treeSelected
	pane.mu.Unlock()
	if selected != "e2" {
		t.Fatalf("default selection = %q, want active leaf e2", selected)
	}
}

func TestSessionTreeBranchForkLabelAndNavigate(t *testing.T) {
	core := &treeTestClient{tree: treeFixture()}
	pane := New(core, "session-1")
	defer pane.Close()
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)

	openTree(t, tt, pane)

	// Branch to the first entry.
	if err := tt.Click("Tree entry e1"); err != nil {
		t.Fatalf("select e1: %v", err)
	}
	tt.Frame()
	if err := tt.Click("分支"); err != nil {
		t.Fatalf("branch: %v", err)
	}
	waitTree(t, "branch command", func() bool { return core.callCount() >= 1 })
	if call := core.callAt(t, 0); call.op != "branch" || call.entryID != "e1" {
		t.Fatalf("branch call = %+v", call)
	}
	waitTree(t, "leaf after branch", func() bool {
		pane.mu.Lock()
		defer pane.mu.Unlock()
		return pane.treeLeaf == "e1" && !pane.treeBusy
	})
	tt.Frame()
	if !tt.HasText("当前叶子：实现会话树") {
		t.Fatalf("tree header did not follow branch: %q", tt.Texts())
	}

	// Fork at the first entry.
	if err := tt.Click("分叉"); err != nil {
		t.Fatalf("fork: %v", err)
	}
	waitTree(t, "fork command", func() bool { return core.callCount() >= 2 })
	if call := core.callAt(t, 1); call.op != "fork" || call.entryID != "e1" {
		t.Fatalf("fork call = %+v", call)
	}
	waitTree(t, "fork finished", func() bool {
		pane.mu.Lock()
		defer pane.mu.Unlock()
		return !pane.treeBusy
	})
	tt.Frame()

	// Label the first entry.
	if err := tt.Click("标签"); err != nil {
		t.Fatalf("open label editor: %v", err)
	}
	tt.Frame()
	field, ok := tt.AccessByRole(ui.RoleTextField, "标签名称")
	if !ok {
		t.Fatalf("tree label field missing: %q", tt.Texts())
	}
	tt.ClickAt(field.Bounds.X+field.Bounds.W/2, field.Bounds.Y+field.Bounds.H/2)
	tt.Type("起点")
	tt.Frame()
	if err := tt.Click("保存标签"); err != nil {
		t.Fatalf("save label: %v", err)
	}
	waitTree(t, "label command", func() bool { return core.callCount() >= 3 })
	if call := core.callAt(t, 2); call.op != "label" || call.entryID != "e1" || call.label != "起点" {
		t.Fatalf("label call = %+v", call)
	}
	waitTree(t, "label finished", func() bool {
		pane.mu.Lock()
		defer pane.mu.Unlock()
		return !pane.treeBusy && pane.treeLabelEdit == ""
	})
	tt.Frame()
	if !tt.HasText("起点") {
		t.Fatalf("tree did not show the new label: %q", tt.Texts())
	}

	// Navigate with summarize.
	if err := tt.Click("压缩摘要"); err != nil {
		t.Fatalf("toggle summarize: %v", err)
	}
	tt.Frame()
	if err := tt.Click("跳转"); err != nil {
		t.Fatalf("navigate: %v", err)
	}
	waitTree(t, "navigate command", func() bool { return core.callCount() >= 4 })
	call := core.callAt(t, 3)
	if call.op != "navigate" || call.entryID != "e1" || !call.summarize {
		t.Fatalf("navigate call = %+v", call)
	}
}

func TestSessionTreeUnsupportedErrorIsReadable(t *testing.T) {
	core := &treeTestClient{
		tree:   treeFixture(),
		actErr: errors.New("harness: unsupported command: session.branch"),
	}
	pane := New(core, "session-1")
	defer pane.Close()
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)

	openTree(t, tt, pane)
	if err := tt.Click("Tree entry e1"); err != nil {
		t.Fatalf("select e1: %v", err)
	}
	tt.Frame()
	if err := tt.Click("分支"); err != nil {
		t.Fatalf("branch: %v", err)
	}
	waitTree(t, "branch error", func() bool {
		pane.mu.Lock()
		defer pane.mu.Unlock()
		return !pane.treeBusy && pane.treeErr != ""
	})
	tt.Frame()
	if !tt.HasText("unsupported command: session.branch") {
		t.Fatalf("tree error not shown: %q", tt.Texts())
	}
	pane.mu.Lock()
	errText := pane.treeErr
	pane.mu.Unlock()
	if errText == "" {
		t.Fatal("tree error was cleared")
	}
}

func TestSessionTreeHidesMutationsUnsupportedByHarness(t *testing.T) {
	core := &treeTestClient{tree: treeFixture()}
	pane := New(core, "session-1")
	defer pane.Close()
	pane.capabilities = &protocol.HarnessCapabilities{SessionTree: true, Fork: true}
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)

	openTree(t, tt, pane)
	if _, ok := tt.Find("分支"); ok {
		t.Fatalf("unsupported branch control shown: %q", tt.Texts())
	}
	if _, ok := tt.Find("跳转"); ok {
		t.Fatalf("unsupported navigate control shown: %q", tt.Texts())
	}
	if _, ok := tt.Find("分叉"); !ok {
		t.Fatalf("supported fork control missing: %q", tt.Texts())
	}
	if !tt.HasText("当前 harness 不支持分支、跳转或标签") {
		t.Fatalf("capability hint missing: %q", tt.Texts())
	}
}

func TestSessionTreeLoadErrorKeepsPopoverUsable(t *testing.T) {
	core := &treeTestClient{tree: treeFixture(), loadErr: errors.New("adapter offline")}
	pane := New(core, "session-1")
	defer pane.Close()
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)

	tt.Frame()
	openMore(t, tt)
	if err := tt.Click("Session tree"); err != nil {
		t.Fatalf("open session tree: %v", err)
	}
	tt.Frame()
	waitTree(t, "tree load error", func() bool {
		pane.mu.Lock()
		defer pane.mu.Unlock()
		return !pane.treeLoading && pane.treeErr != ""
	})
	tt.Frame()
	if !tt.HasText("adapter offline") {
		t.Fatalf("load error not shown: %q", tt.Texts())
	}
	if !tt.HasText("重试") {
		t.Fatalf("retry action missing: %q", tt.Texts())
	}
	if _, ok := tt.Find("Session tree"); !ok {
		t.Fatal("composer tree control disappeared after a load error")
	}
}

func TestTreeEntryNameFallsBackToPreview(t *testing.T) {
	text := "hello\nsecond line"
	entries := []protocol.SessionEntry{
		{Id: "a", Kind: "user", Text: &text},
		{Id: "b", Kind: "user", Label: new("named")},
	}
	if got := treeEntryName(entries, "a"); got != "hello" {
		t.Fatalf("preview name = %q", got)
	}
	if got := treeEntryName(entries, "b"); got != "named" {
		t.Fatalf("label name = %q", got)
	}
	if got := treeEntryName(entries, "missing"); got != "—" {
		t.Fatalf("missing name = %q", got)
	}
}
