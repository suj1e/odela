package files

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/editor"
)

func writeFile(t *testing.T, path, text string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestStoreListReadWrite(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "b.txt"), "b")
	writeFile(t, filepath.Join(root, "a.txt"), "a")
	if err := os.MkdirAll(filepath.Join(root, "sub"), 0o755); err != nil {
		t.Fatal(err)
	}

	store := NewStore(root)
	entries, err := store.List(root)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if len(entries) != 3 {
		t.Fatalf("got %d entries, want 3", len(entries))
	}
	if !entries[0].IsDir || entries[0].Name != "sub" {
		t.Fatalf("directories must come first, got %+v", entries[0])
	}
	if entries[1].Name != "a.txt" || entries[2].Name != "b.txt" {
		t.Fatalf("files must be name ordered, got %+v", entries[1:])
	}

	data, err := store.Read(filepath.Join(root, "a.txt"))
	if err != nil || string(data) != "a" {
		t.Fatalf("Read = %q, %v", data, err)
	}
	if err := store.Write(filepath.Join(root, "a.txt"), []byte("changed")); err != nil {
		t.Fatalf("Write: %v", err)
	}
	data, _ = os.ReadFile(filepath.Join(root, "a.txt"))
	if string(data) != "changed" {
		t.Fatalf("write not applied: %q", data)
	}

	if _, err := store.List(filepath.Join(root, "missing")); err == nil {
		t.Fatal("List of a missing directory must fail")
	} else if !strings.Contains(err.Error(), filepath.Join(root, "missing")) {
		t.Fatalf("error must name the directory, got %v", err)
	}
}

func TestStoreBranch(t *testing.T) {
	root := t.TempDir()
	git := filepath.Join(root, ".git")
	if err := os.MkdirAll(git, 0o755); err != nil {
		t.Fatal(err)
	}
	writeFile(t, filepath.Join(git, "HEAD"), "ref: refs/heads/feature/files\n")

	branch, ok := NewStore(root).Branch()
	if !ok || branch != "feature/files" {
		t.Fatalf("Branch = %q, %v; want feature/files, true", branch, ok)
	}

	writeFile(t, filepath.Join(git, "HEAD"), "0123456789abcdef0123456789abcdef01234567\n")
	branch, ok = NewStore(root).Branch()
	if !ok || branch != "0123456" {
		t.Fatalf("detached Branch = %q, %v; want 0123456, true", branch, ok)
	}

	if _, ok := NewStore(t.TempDir()).Branch(); ok {
		t.Fatal("a directory outside a repository must have no branch")
	}
}

func TestPaneOpenEditSave(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "a.txt")
	writeFile(t, path, "old\n")

	p := New(Config{Root: root})
	if err := p.openFile(path); err != nil {
		t.Fatalf("openFile: %v", err)
	}
	if p.lastError != "" {
		t.Fatalf("open failed: %s", p.lastError)
	}
	if p.buffer == nil || p.buffer.String() != "old\n" {
		t.Fatalf("buffer = %v, want old text", p.buffer)
	}
	if p.buffer.Modified() {
		t.Fatal("a freshly opened buffer must not be modified")
	}

	p.buffer.Edit(editor.Edit{Start: 0, End: 0, Text: "new\n"})
	if !p.buffer.Modified() {
		t.Fatal("editing must mark the buffer modified")
	}
	if p.diff == nil || len(p.diff.Hunks()) == 0 {
		t.Fatal("diff must report the unsaved change")
	}
	p.save()
	if p.lastError != "" {
		t.Fatalf("save failed: %s", p.lastError)
	}
	if p.buffer.Modified() {
		t.Fatal("a saved buffer must not be modified")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if string(data) != "new\nold\n" {
		t.Fatalf("saved text = %q", data)
	}
	if p.diff != nil && len(p.diff.Hunks()) != 0 {
		t.Fatalf("diff after save has %d hunks, want none", len(p.diff.Hunks()))
	}
}

func TestPaneSaveErrorIsReadable(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "sub")
	path := filepath.Join(dir, "a.txt")
	writeFile(t, path, "old\n")

	p := New(Config{Root: root})
	if err := p.openFile(path); err != nil {
		t.Fatalf("openFile: %v", err)
	}
	p.buffer.Edit(editor.Edit{Start: 0, End: 0, Text: "new\n"})

	if err := os.RemoveAll(dir); err != nil {
		t.Fatal(err)
	}
	p.save()

	if p.lastError == "" {
		t.Fatal("a failed save must set an error")
	}
	if !strings.Contains(p.lastError, "保存失败") || !strings.Contains(p.lastError, path) {
		t.Fatalf("error must be readable and name the path, got %q", p.lastError)
	}
	if !p.buffer.Modified() {
		t.Fatal("a failed save must leave the buffer modified")
	}
}

func TestPaneOpenErrorIsReadable(t *testing.T) {
	p := New(Config{Root: t.TempDir()})
	path := filepath.Join(p.root, "missing.txt")
	if err := p.openFile(path); err == nil {
		t.Fatal("opening a missing file must fail")
	}
	if !strings.Contains(p.lastError, "打开失败") || !strings.Contains(p.lastError, path) {
		t.Fatalf("open error = %q", p.lastError)
	}
	if p.buffer != nil {
		t.Fatal("a failed open must not replace the buffer")
	}
}

func TestViewRendersTreeAndBranch(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "a.txt"), "hello")
	if err := os.MkdirAll(filepath.Join(root, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	writeFile(t, filepath.Join(root, ".git", "HEAD"), "ref: refs/heads/main\n")

	p := New(Config{Root: root})
	tester := ui.NewTester(p.View, 1000, 700)
	tester.Frame()

	if !tester.HasText("a.txt") {
		t.Fatalf("tree must show a.txt; texts: %v", tester.Texts())
	}
	if !tester.HasText("main") {
		t.Fatalf("header must show the branch; texts: %v", tester.Texts())
	}
}

func TestPaneOpenPublic(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "dir", "a.txt")
	writeFile(t, path, "hello")

	p := New(Config{Root: root})
	if err := p.Open("dir/a.txt"); err != nil {
		t.Fatalf("Open relative: %v", err)
	}
	if p.openPath != path {
		t.Fatalf("openPath = %q, want %q", p.openPath, path)
	}
	if p.buffer == nil || p.buffer.String() != "hello" {
		t.Fatalf("buffer = %v, want the file text", p.buffer)
	}

	if err := p.Open(root); err == nil {
		t.Fatal("opening a directory must fail")
	}

	outside := filepath.Join(t.TempDir(), "outside.txt")
	writeFile(t, outside, "no")
	for _, candidate := range []string{outside, "../outside.txt", ""} {
		if err := p.Open(candidate); err == nil {
			t.Fatalf("Open(%q) must fail", candidate)
		}
		if p.lastError == "" {
			t.Fatalf("Open(%q) must leave a readable error", candidate)
		}
	}
	if err := p.Open("missing.txt"); err == nil {
		t.Fatal("opening a missing file must fail")
	}
}

func TestPaneRevealExpandsAncestors(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "a", "b", "c.txt")
	writeFile(t, path, "hello")

	p := New(Config{Root: root})
	if err := p.Reveal("a/b/c.txt"); err != nil {
		t.Fatalf("Reveal: %v", err)
	}
	for _, dir := range []string{root, filepath.Join(root, "a"), filepath.Join(root, "a", "b")} {
		if !*p.openFlag(dir) {
			t.Fatalf("%s must be expanded", dir)
		}
	}
	if p.revealed != path {
		t.Fatalf("revealed = %q, want %q", p.revealed, path)
	}

	// The tree builds from the expanded state, so the revealed file shows.
	tester := ui.NewTester(p.View, 1000, 700)
	tester.Frame()
	if !tester.HasText("c.txt") {
		t.Fatalf("revealed file must show; texts: %v", tester.Texts())
	}

	if err := p.Reveal(filepath.Join(root, "a")); err != nil {
		t.Fatalf("Reveal directory: %v", err)
	}
	if !*p.openFlag(filepath.Join(root, "a")) {
		t.Fatal("a revealed directory must be expanded")
	}
	if err := p.Reveal("missing"); err == nil {
		t.Fatal("revealing a missing path must fail")
	}
	if err := p.Reveal(filepath.Join(t.TempDir(), "outside")); err == nil {
		t.Fatal("revealing a path outside the root must fail")
	}
}

func TestPaneRejectsSymlinkEscape(t *testing.T) {
	root := t.TempDir()
	outside := t.TempDir()
	writeFile(t, filepath.Join(outside, "secret.txt"), "no")
	link := filepath.Join(root, "link")
	if err := os.Symlink(outside, link); err != nil {
		t.Skipf("symlinks unavailable: %v", err)
	}

	p := New(Config{Root: root})
	if err := p.Open(filepath.Join("link", "secret.txt")); err == nil {
		t.Fatal("opening through a symlink out of the root must fail")
	} else if !strings.Contains(err.Error(), "outside") {
		t.Fatalf("error = %v, want an outside-the-workspace error", err)
	}
	if err := p.Reveal("link"); err == nil {
		t.Fatal("revealing a symlink out of the root must fail")
	}
}

func TestStoreBranches(t *testing.T) {
	root := t.TempDir()
	git := filepath.Join(root, ".git")
	writeFile(t, filepath.Join(git, "HEAD"), "ref: refs/heads/main\n")
	writeFile(t, filepath.Join(git, "refs", "heads", "main"), "0123456789abcdef\n")
	writeFile(t, filepath.Join(git, "refs", "heads", "feat", "x"), "0123456789abcdef\n")
	writeFile(t, filepath.Join(git, "packed-refs"),
		"# pack-refs\n0123456789abcdef refs/heads/old\n^0123456789abcdef\n")

	got := NewStore(root).Branches()
	want := []string{"main", "feat/x", "old"}
	if strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("Branches = %v, want %v", got, want)
	}
	writeFile(t, filepath.Join(git, "HEAD"), "0123456789abcdef\n")
	if got := NewStore(root).Branches(); len(got) != 3 || got[0] != "feat/x" || got[2] != "old" {
		t.Fatalf("detached Branches = %v, want [feat/x main old]", got)
	}
	if got := NewStore(t.TempDir()).Branches(); len(got) != 0 {
		t.Fatalf("Branches outside a repository = %v", got)
	}
}

func TestContentRendersSubTabsTreeAndFooter(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "a.txt"), "hello")
	writeFile(t, filepath.Join(root, ".git", "HEAD"), "ref: refs/heads/main\n")

	p := New(Config{Root: root})
	tester := ui.NewTester(p.Content, 420, 640)
	tester.Frame()

	for _, label := range []string{"文件夹", "diff", "branches"} {
		if _, ok := tester.Find(label); !ok {
			t.Fatalf("sub-tab %q must show; texts: %v", label, tester.Texts())
		}
	}
	if !tester.HasText("a.txt") {
		t.Fatalf("folder tab must show the tree; texts: %v", tester.Texts())
	}
	if !tester.HasText("当前分支") || !tester.HasText("main") {
		t.Fatalf("footer must show the current branch; texts: %v", tester.Texts())
	}
	if tester.HasText("刷新") {
		t.Fatalf("Content must not draw the standalone header; texts: %v", tester.Texts())
	}
}

func TestContentDiffTabListsUnsavedChanges(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "a.txt")
	writeFile(t, path, "old\n")

	p := New(Config{Root: root})
	if err := p.openFile(path); err != nil {
		t.Fatalf("openFile: %v", err)
	}
	p.buffer.Edit(editor.Edit{Start: 0, End: 0, Text: "new\n"})

	tester := ui.NewTester(p.Content, 420, 640)
	tester.Frame()
	if err := tester.Click("diff"); err != nil {
		t.Fatalf("click diff: %v", err)
	}
	tester.Frame()

	if p.tab != tabDiff {
		t.Fatalf("tab = %d, want diff", p.tab)
	}
	for _, text := range []string{"a.txt", "+1", "−0"} {
		if !tester.HasText(text) {
			t.Fatalf("diff row must show %q; texts: %v", text, tester.Texts())
		}
	}
	if err := tester.Click("a.txt"); err != nil {
		t.Fatalf("click diff row: %v", err)
	}
	tester.Frame()
	if p.tab != tabFolder || !p.showDiff {
		t.Fatalf("a diff row must open the diff view, tab=%d showDiff=%v", p.tab, p.showDiff)
	}
}

func TestContentBranchesTabListsLocalBranches(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, ".git", "HEAD"), "ref: refs/heads/main\n")
	writeFile(t, filepath.Join(root, ".git", "refs", "heads", "main"), "0123456789abcdef\n")
	writeFile(t, filepath.Join(root, ".git", "refs", "heads", "feat", "desktop-panes"), "0123456789abcdef\n")
	writeFile(t, filepath.Join(root, ".git", "packed-refs"),
		"0123456789abcdef refs/heads/fix/dev-host\n")

	p := New(Config{Root: root})
	tester := ui.NewTester(p.Content, 420, 640)
	tester.Frame()
	if err := tester.Click("branches"); err != nil {
		t.Fatalf("click branches: %v", err)
	}
	tester.Frame()

	if p.tab != tabBranches {
		t.Fatalf("tab = %d, want branches", p.tab)
	}
	for _, text := range []string{"feat/desktop-panes", "fix/dev-host", "current"} {
		if !tester.HasText(text) {
			t.Fatalf("branch list must show %q; texts: %v", text, tester.Texts())
		}
	}
}

func TestViewKeepsStandaloneHeader(t *testing.T) {
	p := New(Config{Root: t.TempDir()})
	tester := ui.NewTester(p.View, 420, 640)
	tester.Frame()
	if _, ok := tester.Find("刷新"); !ok {
		t.Fatalf("View must keep the standalone header; texts: %v", tester.Texts())
	}
	if _, ok := tester.Find("文件夹"); !ok {
		t.Fatalf("View must include Content; texts: %v", tester.Texts())
	}
}

func TestStoreListHidesDotfiles(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "visible.txt"), "v")
	writeFile(t, filepath.Join(root, ".gitignore"), "ignored\n")
	writeFile(t, filepath.Join(root, ".DS_Store"), "junk")
	if err := os.MkdirAll(filepath.Join(root, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}

	store := NewStore(root)
	entries, err := store.List(root)
	if err != nil {
		t.Fatalf("List: %v", err)
	}
	if len(entries) != 1 || entries[0].Name != "visible.txt" {
		t.Fatalf("List = %+v, want only visible.txt", entries)
	}
	if data, err := store.Read(filepath.Join(root, ".gitignore")); err != nil || string(data) != "ignored\n" {
		t.Fatalf("explicit Read of a dotfile = %q, %v", data, err)
	}
}

func TestExplicitPathsReachDotfiles(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, ".gitignore"), "ignored\n")
	writeFile(t, filepath.Join(root, "visible.txt"), "v")

	p := New(Config{Root: root})
	tester := ui.NewTester(p.View, 420, 640)
	tester.Frame()
	if tester.HasText(".gitignore") {
		t.Fatalf("dotfiles must stay hidden by default; texts: %v", tester.Texts())
	}

	if err := p.Open(".gitignore"); err != nil {
		t.Fatalf("Open dotfile: %v", err)
	}
	if p.buffer == nil || p.buffer.String() != "ignored\n" {
		t.Fatalf("buffer = %v, want the dotfile text", p.buffer)
	}

	if err := p.Reveal(".gitignore"); err != nil {
		t.Fatalf("Reveal dotfile: %v", err)
	}
	tester.Frame()
	if !tester.HasText(".gitignore") {
		t.Fatalf("an explicitly revealed dotfile must show; texts: %v", tester.Texts())
	}
}
