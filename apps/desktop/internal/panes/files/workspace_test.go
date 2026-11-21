package files

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/editor"
)

func TestSetRootSwitchesWorkspace(t *testing.T) {
	rootA, rootB := t.TempDir(), t.TempDir()
	writeFile(t, filepath.Join(rootA, "a.txt"), "a")
	writeFile(t, filepath.Join(rootB, "b.txt"), "b")
	writeFile(t, filepath.Join(rootB, ".git", "HEAD"), "ref: refs/heads/next\n")

	p := New(Config{Root: rootA})
	tester := ui.NewTester(p.Content, 420, 640)
	tester.Frame()
	if !tester.HasText("a.txt") {
		t.Fatalf("first workspace must show its tree; texts: %v", tester.Texts())
	}

	if err := p.SetRoot(rootB); err != nil {
		t.Fatalf("SetRoot: %v", err)
	}
	if p.root != rootB || p.store.Root() != rootB {
		t.Fatalf("root = %q, store = %q; want %q", p.root, p.store.Root(), rootB)
	}
	tester.Frame()
	if tester.HasText("a.txt") {
		t.Fatalf("the old workspace must leave the tree; texts: %v", tester.Texts())
	}
	if !tester.HasText("b.txt") {
		t.Fatalf("the new workspace tree must show; texts: %v", tester.Texts())
	}
	if !tester.HasText("next") {
		t.Fatalf("the branch must follow the new workspace; texts: %v", tester.Texts())
	}
}

func TestSetRootRejectsInvalidPaths(t *testing.T) {
	root := t.TempDir()
	file := filepath.Join(root, "a.txt")
	writeFile(t, file, "a")

	p := New(Config{Root: root})
	for _, path := range []string{"", filepath.Join(root, "missing"), file} {
		if err := p.SetRoot(path); err == nil {
			t.Fatalf("SetRoot(%q) must fail", path)
		}
	}
	if p.root != root {
		t.Fatalf("a failed switch must keep the root, got %q want %q", p.root, root)
	}
}

func TestSetRootKeepsFileInsideWorkspace(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "sub", "a.txt")
	writeFile(t, path, "old\n")

	p := New(Config{Root: root})
	if err := p.Open("sub/a.txt"); err != nil {
		t.Fatalf("Open: %v", err)
	}
	p.buffer.Edit(editor.Edit{Start: 0, End: 0, Text: "new\n"})

	if err := p.SetRoot(filepath.Join(root, "sub")); err != nil {
		t.Fatalf("SetRoot: %v", err)
	}
	if p.buffer == nil || p.openPath != path || p.showTree {
		t.Fatalf("an inside file must stay open: buffer=%v path=%q showTree=%v",
			p.buffer != nil, p.openPath, p.showTree)
	}
	if p.notice != "" {
		t.Fatalf("keeping a file must not leave a notice: %q", p.notice)
	}
	p.save()
	if p.lastError != "" {
		t.Fatalf("save after switching: %s", p.lastError)
	}
	data, err := os.ReadFile(path)
	if err != nil || string(data) != "new\nold\n" {
		t.Fatalf("saved = %q, %v", data, err)
	}
}

func TestSetRootClosesFileOutsideWorkspace(t *testing.T) {
	rootA, rootB := t.TempDir(), t.TempDir()
	path := filepath.Join(rootA, "a.txt")
	writeFile(t, path, "old\n")
	writeFile(t, filepath.Join(rootB, "b.txt"), "b")

	p := New(Config{Root: rootA})
	if err := p.openFile(path); err != nil {
		t.Fatalf("openFile: %v", err)
	}
	p.buffer.Edit(editor.Edit{Start: 0, End: 0, Text: "new\n"})

	if err := p.SetRoot(rootB); err != nil {
		t.Fatalf("SetRoot: %v", err)
	}
	if p.buffer != nil || p.openPath != "" || p.state != nil || p.diff != nil {
		t.Fatalf("an outside file must close: buffer=%v path=%q", p.buffer != nil, p.openPath)
	}
	if !strings.Contains(p.notice, "未保存") {
		t.Fatalf("closing unsaved edits must say so, notice = %q", p.notice)
	}

	tester := ui.NewTester(p.Content, 420, 640)
	tester.Frame()
	if !tester.HasText("已切换工作区") {
		t.Fatalf("the switch notice must be readable; texts: %v", tester.Texts())
	}
	if !tester.HasText("b.txt") {
		t.Fatalf("the new tree must show; texts: %v", tester.Texts())
	}
}
