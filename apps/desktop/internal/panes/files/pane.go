// Package files is the files pane: a directory tree, an editor with save, a
// split or unified diff of the changes, and a read-only git branch indicator.
// The view builds UI only; all file IO goes through Store.
package files

import (
	"os"
	"path/filepath"
	"strings"

	"github.com/egoist/mygo/ui/editor"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// Config configures a files pane. Zero values show the process working
// directory.
type Config struct {
	// Root is the workspace root the tree shows.
	Root string
}

// Pane is the built-in files pane.
type Pane struct {
	root  string
	store *Store

	// expanded keeps one open flag per directory across frames, since the
	// tree mutates it in place. listing caches directory reads so a frame
	// does not read the disk again.
	expanded map[string]*bool
	listing  map[string][]Entry
	listErr  map[string]string

	branch    string
	hasBranch bool
	branches  []string

	// tab is the selected sub-tab, and showTree brings the folder tree back
	// while a buffer is open.
	tab      int
	showTree bool

	// hoverPath and hoverData cache the file under the pointer so a frame
	// does not read it again; previewOpen shows the centered preview modal.
	hoverPath   string
	hoverData   *filePreview
	previewOpen bool
	previewData *filePreview

	openPath string
	buffer   *editor.Buffer
	saved    *editor.Buffer
	state    *editor.State
	diff     *editor.DiffState
	showDiff bool

	// revealed is the path Reveal last showed, which the tree scrolls to
	// once, and scrollReveal is spent on that frame.
	revealed     string
	scrollReveal bool

	lastError string
	notice    string
}

// New returns the files pane rooted at the configured workspace.
func New(configs ...Config) *Pane {
	cfg := Config{}
	if len(configs) > 0 {
		cfg = configs[0]
	}
	root := cfg.Root
	if root == "" {
		root, _ = os.Getwd()
	}
	if abs, err := filepath.Abs(root); err == nil {
		root = abs
	}
	p := &Pane{
		root:     root,
		store:    NewStore(root),
		expanded: make(map[string]*bool),
		listing:  make(map[string][]Entry),
		listErr:  make(map[string]string),
	}
	open := true
	p.expanded[root] = &open
	p.readBranch()
	return p
}

// ID implements shell.Pane.
func (*Pane) ID() string { return "files" }

// Kind implements shell.Pane.
func (*Pane) Kind() protocol.PaneKind { return protocol.PaneKindFiles }

// Title implements shell.Pane.
func (*Pane) Title() string { return i18n.L("文件") }

// TabTitle names the open root instead of repeating the pane kind.
func (p *Pane) TabTitle() string {
	if name := filepath.Base(filepath.Clean(p.root)); name != "" && name != "." {
		return name
	}
	return i18n.L("文件")
}

func (p *Pane) openFlag(dir string) *bool {
	if open, ok := p.expanded[dir]; ok {
		return open
	}
	open := false
	p.expanded[dir] = &open
	return &open
}

// entries returns a directory's children from the cache, reading it once.
func (p *Pane) entries(dir string) []Entry {
	if entries, ok := p.listing[dir]; ok {
		return entries
	}
	if _, failed := p.listErr[dir]; failed {
		return nil
	}
	entries, err := p.store.List(dir)
	if err != nil {
		p.listErr[dir] = err.Error()
		return nil
	}
	if extra, ok := p.revealedHidden(dir); ok {
		entries = insertEntry(entries, extra)
	}
	p.listing[dir] = entries
	return entries
}

// revealedHidden returns the dotfile Reveal last pointed at when it sits
// directly in dir. Store.List hides dotfiles, so an explicit reveal adds
// just that one back to the tree.
func (p *Pane) revealedHidden(dir string) (Entry, bool) {
	if p.revealed == "" || filepath.Dir(p.revealed) != dir {
		return Entry{}, false
	}
	name := filepath.Base(p.revealed)
	if !strings.HasPrefix(name, ".") {
		return Entry{}, false
	}
	info, err := os.Stat(p.revealed)
	if err != nil {
		return Entry{}, false
	}
	return Entry{
		Name:  name,
		Path:  p.revealed,
		IsDir: info.IsDir(),
		Size:  info.Size(),
	}, true
}

// insertEntry places extra where Store.List would: directories first, then
// by name.
func insertEntry(entries []Entry, extra Entry) []Entry {
	for i, entry := range entries {
		before := extra.Name < entry.Name
		if extra.IsDir != entry.IsDir {
			before = extra.IsDir
		}
		if before {
			entries = append(entries, Entry{})
			copy(entries[i+1:], entries[i:])
			entries[i] = extra
			return entries
		}
	}
	return append(entries, extra)
}

func (p *Pane) rel(path string) string {
	if path == "" {
		return ""
	}
	if rel, err := filepath.Rel(p.root, path); err == nil && !strings.HasPrefix(rel, "..") {
		return rel
	}
	return path
}

// displayName is the last element of a path.
func displayName(path string) string { return filepath.Base(path) }

// The files pane's sub-tabs.
const (
	tabFolder = iota
	tabDiff
	tabBranches
)

var _ shell.Pane = (*Pane)(nil)

var _ shell.PaneContent = (*Pane)(nil)
