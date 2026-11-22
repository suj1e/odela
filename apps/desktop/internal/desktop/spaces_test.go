package desktop

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

func spaceSnapshot(id, text, cwd string) protocol.SessionSnapshot {
	body := text
	return protocol.SessionSnapshot{
		Seq: 3,
		Session: protocol.Session{
			Id: id, Status: protocol.SessionStatusIdle, Cwd: cwd,
			HarnessId: protocol.HarnessIdOmp, CreatedAt: time.Unix(1, 0),
		},
		Messages: []protocol.Message{{
			Id: "m-" + id, SessionId: id, Role: protocol.MessageRoleAssistant,
			CreatedAt: time.Unix(1, 0),
			Parts: []protocol.MessagePart{{
				Id: "p", Text: &body, Type: protocol.MessagePartTypeText,
			}},
		}},
	}
}

func TestSpacesRestoreAndRenamePersists(t *testing.T) {
	base := t.TempDir()
	d1 := filepath.Join(base, "one")
	d2 := filepath.Join(base, "two")
	_ = os.MkdirAll(d1, 0o700)
	_ = os.MkdirAll(d2, 0o700)
	store := NewSpaceStore(filepath.Join(base, "spaces.json"))
	if err := store.Save([]shell.Space{
		{ID: "s1", Name: "one", Path: d1, Harness: "omp", SessionID: "a", State: shell.SessionIdle, Expanded: true},
		{ID: "s2", Name: "two", Path: d2, Harness: "pi", SessionID: "b", State: shell.SessionDone, Expanded: true},
	}, "s2"); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(store.Path())
	if err != nil || info.Mode().Perm() != 0o600 {
		t.Fatalf("spaces mode = %v, %v", info.Mode().Perm(), err)
	}
	core := &fakeCore{state: client.StateConnected, attached: "b", snapshots: map[string]protocol.SessionSnapshot{
		"a": spaceSnapshot("a", "第一空间", d1),
		"b": spaceSnapshot("b", "第二空间", d2),
	}}
	app, err := New(Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		Root:           base,
		SpacesStore:    store,
		Connect: func(context.Context) (client.CoreClient, error) {
			return core, nil
		},
		DisableControl: true,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	if len(app.Shell().Spaces) != 2 || app.Shell().ActiveSpace != "s2" {
		t.Fatalf("spaces = %+v active = %q", app.Shell().Spaces, app.Shell().ActiveSpace)
	}
	if app.Shell().SessionID != "b" {
		t.Fatalf("session = %q, want b", app.Shell().SessionID)
	}
	tt := ui.NewTester(app.View, 1000, 700)
	if !tt.HasText("第二空间") {
		t.Fatalf("texts %q missing active transcript", tt.Texts())
	}

	app.Shell().BeginRename("s1")
	app.Shell().CommitRename("renamed-one")
	if app.spaces[0].Name != "renamed-one" {
		t.Fatalf("app space = %q", app.spaces[0].Name)
	}
	spaces, _, err := store.Load()
	if err != nil {
		t.Fatal(err)
	}
	if spaces[0].Name != "renamed-one" {
		t.Fatalf("persisted name = %q", spaces[0].Name)
	}
}

func TestSwitchSpaceSeedsTranscriptAndRoots(t *testing.T) {
	base := t.TempDir()
	d1 := filepath.Join(base, "one")
	d2 := filepath.Join(base, "two")
	_ = os.MkdirAll(d1, 0o700)
	_ = os.MkdirAll(d2, 0o700)
	store := NewSpaceStore(filepath.Join(base, "spaces.json"))
	_ = store.Save([]shell.Space{
		{ID: "s1", Name: "one", Path: d1, Harness: "omp", SessionID: "a", State: shell.SessionIdle, Expanded: true},
		{ID: "s2", Name: "two", Path: d2, Harness: "pi", SessionID: "b", State: shell.SessionDone, Expanded: true},
	}, "s1")
	core := &fakeCore{state: client.StateConnected, attached: "a", snapshots: map[string]protocol.SessionSnapshot{
		"a": spaceSnapshot("a", "第一空间", d1),
		"b": spaceSnapshot("b", "第二空间", d2),
	}}
	files := &fakeFiles{}
	term := &fakeTerminal{}
	app, err := New(Options{
		SkipOnboarding: true, SkipSettings: true, Root: base,
		SpacesStore: store, Files: files, Terminal: term,
		Connect:        func(context.Context) (client.CoreClient, error) { return core, nil },
		DisableControl: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	app.activateSpace("s2")
	if core.attached != "b" || app.session != "b" {
		t.Fatalf("attached=%q session=%q", core.attached, app.session)
	}
	if files.root != d2 || term.dir != d2 {
		t.Fatalf("files root=%q terminal dir=%q", files.root, term.dir)
	}
	if _, active, _ := store.Load(); active != "s2" {
		t.Fatalf("persisted active = %q", active)
	}
	tt := ui.NewTester(app.View, 1000, 700)
	if !tt.HasText("第二空间") {
		t.Fatalf("texts %q missing switched transcript", tt.Texts())
	}
	if tt.HasText("第一空间") {
		t.Fatalf("old transcript still shown: %q", tt.Texts())
	}
}

func TestAddSpaceModalValidationAndOpen(t *testing.T) {
	base := t.TempDir()
	picked := filepath.Join(base, "picked")
	_ = os.MkdirAll(picked, 0o700)
	core := &fakeCore{state: client.StateConnected}
	core.openSnapshot = spaceSnapshot("opened-session", "初始会话", base)
	app, err := New(Options{
		SkipOnboarding: true, SkipSettings: true, Root: base,
		ChooseFolder:   func() (string, error) { return picked, nil },
		Connect:        func(context.Context) (client.CoreClient, error) { return core, nil },
		DisableControl: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	core.openSnapshot = spaceSnapshot("added-space", "新增空间", picked)

	tt := ui.NewTester(app.View, 1000, 700)
	if err := tt.Click("Add space"); err != nil {
		t.Fatalf("open add space: %v", err)
	}
	tt.Frame()
	if !tt.HasText("选择文件夹…") {
		t.Fatalf("modal texts %q", tt.Texts())
	}
	_ = tt.Click("添加")
	tt.Frame()
	if len(app.spaces) != 1 {
		t.Fatalf("Add without a folder created a space: %+v", app.spaces)
	}
	if err := tt.Click("权限模式"); err != nil {
		t.Fatalf("open permission mode: %v", err)
	}
	tt.Frame()
	if err := tt.Click("完全访问（YOLO，全部自动批准）"); err != nil {
		t.Fatalf("choose yolo: %v", err)
	}
	tt.Frame()

	if err := tt.Click("选择文件夹…"); err != nil {
		t.Fatalf("choose folder: %v", err)
	}
	tt.Frame()
	if !tt.HasText(picked) {
		t.Fatalf("chosen path missing: %q", tt.Texts())
	}
	if err := tt.Click("添加"); err != nil {
		t.Fatalf("add: %v", err)
	}
	tt.Frame()
	if len(app.spaces) != 2 {
		t.Fatalf("spaces = %+v", app.spaces)
	}
	added := app.spaces[1]
	if added.SessionID != "added-space" || added.Path != picked || added.Harness != "omp" {
		t.Fatalf("added = %+v", added)
	}
	if added.ApprovalMode != "yolo" || core.lastApproval != "yolo" {
		t.Fatalf("approval mode = %q/%q, want yolo", added.ApprovalMode, core.lastApproval)
	}
	if core.lastCwd != picked || core.lastHarness != protocol.HarnessIdOmp {
		t.Fatalf("OpenSession harness=%q cwd=%q", core.lastHarness, core.lastCwd)
	}
	if app.activeSpace != added.ID {
		t.Fatalf("active space = %q, want %q", app.activeSpace, added.ID)
	}
	if !tt.HasText("新增空间") {
		t.Fatalf("texts %q missing new transcript", tt.Texts())
	}
}

func TestAddSpaceRejectsInvalidInput(t *testing.T) {
	base := t.TempDir()
	app, err := New(Options{
		SkipOnboarding: true, SkipSettings: true, Root: base,
		Connect: func(context.Context) (client.CoreClient, error) {
			return &fakeCore{state: client.StateConnected}, nil
		},
		DisableControl: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := app.addSpace("", "omp", "always-ask"); err == nil {
		t.Fatal("empty path accepted")
	}
	if err := app.addSpace(filepath.Join(base, "missing"), "omp", "always-ask"); err == nil {
		t.Fatal("missing directory accepted")
	}
	dir := filepath.Join(base, "ok")
	_ = os.MkdirAll(dir, 0o700)
	if err := app.addSpace(dir, "bogus", "always-ask"); err == nil {
		t.Fatal("unknown harness accepted")
	}
}
