package files

import (
	"bytes"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"unicode/utf8"
)

// Entry is one child of a directory in the files pane.
type Entry struct {
	Name  string
	Path  string
	IsDir bool
	Size  int64
}

// Store is the files pane's file system boundary: the view never reads or
// writes a file itself, so IO and its errors stay in one place. A Store is
// rooted at the workspace it shows; paths are absolute.
type Store struct {
	root string
}

// NewStore returns a store for the workspace rooted at root.
func NewStore(root string) *Store { return &Store{root: root} }

// Root returns the workspace root the store was made for.
func (s *Store) Root() string { return s.root }

// List returns the children of dir, directories first and each group in
// name order. The error names the directory so the pane can show it as is.
func (s *Store) List(dir string) ([]Entry, error) {
	children, err := os.ReadDir(dir)
	if err != nil {
		return nil, fmt.Errorf("list %s: %w", dir, err)
	}
	entries := make([]Entry, 0, len(children))
	for _, child := range children {
		// Dotfiles stay out of the tree by default; Store.Read and the
		// pane's explicit open/reveal paths still reach them.
		if strings.HasPrefix(child.Name(), ".") {
			continue
		}
		entry := Entry{
			Name:  child.Name(),
			Path:  filepath.Join(dir, child.Name()),
			IsDir: child.IsDir(),
		}
		// A symlink is not followed: the tree never recurses through one,
		// so a link back up the tree cannot loop.
		if info, err := child.Info(); err == nil && info.Mode().IsRegular() {
			entry.Size = info.Size()
		}
		entries = append(entries, entry)
	}
	sort.SliceStable(entries, func(i, j int) bool {
		if entries[i].IsDir != entries[j].IsDir {
			return entries[i].IsDir
		}
		return entries[i].Name < entries[j].Name
	})
	return entries, nil
}

// Read returns the contents of path.
func (s *Store) Read(path string) ([]byte, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", path, err)
	}
	return data, nil
}

// Write replaces the contents of path, keeping the mode of an existing file
// and creating a new one readable by its owner. The error names the path.
func (s *Store) Write(path string, data []byte) error {
	mode := os.FileMode(0o644)
	if info, err := os.Stat(path); err == nil {
		mode = info.Mode().Perm()
	}
	if err := os.WriteFile(path, data, mode); err != nil {
		return fmt.Errorf("write %s: %w", path, err)
	}
	return nil
}

// PreviewLimit caps how much of a file a preview reads.
const PreviewLimit = 64 << 10

// Preview is a read-only sample of a file for the hover card and modal.
type Preview struct {
	// Text is the file's start, up to PreviewLimit bytes.
	Text string
	// Size is the whole file's size in bytes.
	Size int64
	// Truncated reports that the file is longer than Text.
	Truncated bool
	// Binary reports content that is not text, as a NUL byte or invalid
	// UTF-8 in the sample.
	Binary bool
}

// Preview reads at most PreviewLimit bytes of path. It never loads a large
// file whole, and names path in a read error so the pane can show it as is.
func (s *Store) Preview(path string) (Preview, error) {
	info, err := os.Stat(path)
	if err != nil {
		return Preview{}, fmt.Errorf("preview %s: %w", path, err)
	}
	if !info.Mode().IsRegular() {
		return Preview{}, fmt.Errorf("preview %s: not a regular file", path)
	}

	f, err := os.Open(path)
	if err != nil {
		return Preview{}, fmt.Errorf("preview %s: %w", path, err)
	}
	defer f.Close()

	// Read a few bytes past the cap so a multi-byte rune at the boundary
	// can be dropped whole rather than mistaken for binary text.
	buf := make([]byte, PreviewLimit+utf8.UTFMax)
	n, err := io.ReadFull(f, buf)
	if err != nil && err != io.EOF && err != io.ErrUnexpectedEOF {
		return Preview{}, fmt.Errorf("preview %s: %w", path, err)
	}
	if n > PreviewLimit {
		cut := PreviewLimit
		for cut > 0 && !utf8.RuneStart(buf[cut]) {
			cut--
		}
		n = cut
	}
	data := buf[:n]
	return Preview{
		Text:      string(data),
		Size:      info.Size(),
		Truncated: info.Size() > int64(n),
		Binary:    bytes.IndexByte(data, 0) >= 0 || !utf8.Valid(data),
	}, nil
}

// Branch reads the checked-out git branch of the repository containing the
// workspace, without running git. It reports false when the workspace is not
// in a repository; a detached HEAD reports the short commit hash.
func (s *Store) Branch() (string, bool) {
	name, _, ok := headOf(s.root)
	return name, ok
}

// Branches returns the local branches of the repository containing the
// workspace, the checked-out branch first and the rest in name order. A
// detached HEAD adds no branch; an empty result means no repository.
func (s *Store) Branches() []string {
	_, common, ok := gitDirs(s.root)
	if !ok {
		return nil
	}
	current, attached, _ := headOf(s.root)

	names := make(map[string]bool)
	add := func(name string) {
		if name != "" && !(attached && name == current) {
			names[name] = true
		}
	}
	heads := filepath.Join(common, "refs", "heads")
	_ = filepath.Walk(heads, func(path string, info os.FileInfo, err error) error {
		if err != nil || info == nil || info.IsDir() {
			return nil
		}
		if name, err := filepath.Rel(heads, path); err == nil {
			add(filepath.ToSlash(name))
		}
		return nil
	})
	if data, err := os.ReadFile(filepath.Join(common, "packed-refs")); err == nil {
		for _, line := range strings.Split(string(data), "\n") {
			line = strings.TrimSpace(line)
			if line == "" || line[0] == '#' || line[0] == '^' {
				continue
			}
			fields := strings.Fields(line)
			if len(fields) != 2 {
				continue
			}
			if name, ok := strings.CutPrefix(fields[1], "refs/heads/"); ok {
				add(name)
			}
		}
	}

	rest := make([]string, 0, len(names))
	for name := range names {
		rest = append(rest, name)
	}
	sort.Strings(rest)
	if attached && current != "" {
		return append([]string{current}, rest...)
	}
	return rest
}

// headOf walks up from root to the nearest .git and reads its HEAD. A .git
// file, as a worktree has, names the directory holding HEAD.
func headOf(root string) (name string, attached, ok bool) {
	headDir, _, found := gitDirs(root)
	if !found {
		return "", false, false
	}
	return readHEAD(filepath.Join(headDir, "HEAD"))
}

// gitDirs returns the directory holding HEAD and the repository's common
// directory, where refs live. They differ in a worktree, whose .git file
// names a directory under the main repository's .git/worktrees.
func gitDirs(root string) (headDir, commonDir string, ok bool) {
	dir := root
	for {
		gitPath := filepath.Join(dir, ".git")
		if info, err := os.Stat(gitPath); err == nil {
			if info.IsDir() {
				return gitPath, gitPath, true
			}
			data, err := os.ReadFile(gitPath)
			if err != nil {
				return "", "", false
			}
			line := strings.TrimSpace(string(data))
			target, found := strings.CutPrefix(line, "gitdir:")
			if !found {
				return "", "", false
			}
			target = strings.TrimSpace(target)
			if !filepath.IsAbs(target) {
				target = filepath.Join(dir, target)
			}
			common := target
			if data, err := os.ReadFile(filepath.Join(target, "commondir")); err == nil {
				if dir := strings.TrimSpace(string(data)); dir != "" {
					if !filepath.IsAbs(dir) {
						dir = filepath.Join(target, dir)
					}
					common = filepath.Clean(dir)
				}
			}
			return target, common, true
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return "", "", false
		}
		dir = parent
	}
}

// readHEAD parses a git HEAD file: a ref names its branch (attached), a bare
// hash is a detached checkout.
func readHEAD(path string) (string, bool, bool) {
	data, err := os.ReadFile(path)
	if err != nil {
		return "", false, false
	}
	line := strings.TrimSpace(string(data))
	if ref, ok := strings.CutPrefix(line, "ref:"); ok {
		ref = strings.TrimSpace(ref)
		if ref == "" {
			return "", false, false
		}
		// A branch shows its name; any other ref, as a tag, shows as is.
		if name, ok := strings.CutPrefix(ref, "refs/heads/"); ok && name != "" {
			return name, true, true
		}
		return ref, false, true
	}
	if len(line) >= 7 && isHex(line) {
		return line[:7], false, true
	}
	return "", false, false
}

func isHex(s string) bool {
	for _, r := range s {
		if r >= '0' && r <= '9' || r >= 'a' && r <= 'f' || r >= 'A' && r <= 'F' {
			continue
		}
		return false
	}
	return true
}
