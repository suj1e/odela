package session_test

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/session"
)

func TestDirectoriesListsVisibleChildren(t *testing.T) {
	root := t.TempDir()
	for _, name := range []string{"alpha", "zeta", ".hidden"} {
		if err := os.Mkdir(filepath.Join(root, name), 0o755); err != nil {
			t.Fatalf("mkdir %s: %v", name, err)
		}
	}
	if err := os.WriteFile(filepath.Join(root, "file.txt"), []byte("x"), 0o644); err != nil {
		t.Fatalf("write file: %v", err)
	}

	manager := newManager(t, t.TempDir())
	list, err := manager.Directories(root)
	if err != nil {
		t.Fatalf("directories: %v", err)
	}
	if list.Path != root {
		t.Fatalf("path = %q, want %q", list.Path, root)
	}
	if list.Parent == nil || *list.Parent != filepath.Dir(root) {
		t.Fatalf("parent = %v, want %q", list.Parent, filepath.Dir(root))
	}
	names := make([]string, len(list.Entries))
	for index, entry := range list.Entries {
		names[index] = entry.Name
	}
	want := []string{"alpha", "zeta"}
	if len(names) != len(want) || names[0] != want[0] || names[1] != want[1] {
		t.Fatalf("entries = %v, want %v", names, want)
	}
}

func TestCreateDirectoryRejectsTraversalAndDuplicates(t *testing.T) {
	root := t.TempDir()
	manager := newManager(t, t.TempDir())

	path, err := manager.CreateDirectory(root, "new-project")
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if path != filepath.Join(root, "new-project") {
		t.Fatalf("path = %q", path)
	}
	info, err := os.Stat(path)
	if err != nil || !info.IsDir() {
		t.Fatalf("created folder missing: %v", err)
	}

	if _, err := manager.CreateDirectory(root, "../escape"); !errors.Is(err, session.ErrInvalidFolderName) {
		t.Fatalf("traversal err = %v", err)
	}
	if _, err := manager.CreateDirectory(root, "nested/name"); !errors.Is(err, session.ErrInvalidFolderName) {
		t.Fatalf("separator err = %v", err)
	}
	if _, err := manager.CreateDirectory(root, "new-project"); !errors.Is(err, session.ErrFolderExists) {
		t.Fatalf("duplicate err = %v", err)
	}
}
