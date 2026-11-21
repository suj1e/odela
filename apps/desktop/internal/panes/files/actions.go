package files

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/egoist/mygo/ui/editor"
)

// Open opens path in the editor. A relative path is taken from the workspace
// root; the path must resolve, through symlinks, inside the root, and name a
// regular file. It is the files.open control command's entry point.
func (p *Pane) Open(path string) error {
	abs, err := p.resolve(path)
	if err != nil {
		p.lastError = "打开失败：" + err.Error()
		return err
	}
	info, err := os.Stat(abs)
	if err != nil {
		err = fmt.Errorf("files: %s: %w", path, err)
		p.lastError = "打开失败：" + err.Error()
		return err
	}
	if !info.Mode().IsRegular() {
		err = fmt.Errorf("files: %s is not a regular file", path)
		p.lastError = "打开失败：" + err.Error()
		return err
	}
	return p.openFile(abs)
}

// Reveal expands the tree down to path and scrolls it into view. A relative
// path is taken from the workspace root; the path must resolve inside the
// root. It is the files.reveal control command's entry point.
func (p *Pane) Reveal(path string) error {
	abs, err := p.resolve(path)
	if err != nil {
		p.lastError = "显示失败：" + err.Error()
		return err
	}
	p.tab = tabFolder
	p.showTree = true
	p.revealPath(abs)
	p.lastError = ""
	return nil
}

// SetRoot switches the pane to the workspace at path. It validates that
// path is a directory, clears every listing and the git state, and keeps the
// open file only while it stays inside the new workspace; otherwise it
// closes the buffer with a readable notice.
func (p *Pane) SetRoot(path string) error {
	if strings.TrimSpace(path) == "" {
		return fmt.Errorf("files: workspace path is required")
	}
	abs, err := filepath.Abs(path)
	if err != nil {
		return fmt.Errorf("files: %s: %w", path, err)
	}
	info, err := os.Stat(abs)
	if err != nil {
		return fmt.Errorf("files: %s: %w", path, err)
	}
	if !info.IsDir() {
		return fmt.Errorf("files: %s is not a directory", path)
	}

	p.root = abs
	p.store = NewStore(abs)
	p.expanded = make(map[string]*bool)
	open := true
	p.expanded[abs] = &open
	p.listing = make(map[string][]Entry)
	p.listErr = make(map[string]string)
	p.revealed = ""
	p.scrollReveal = false
	p.lastError = ""
	p.notice = ""
	p.tab = tabFolder
	p.previewOpen = false
	p.previewData = nil
	p.forgetHover()

	if p.buffer != nil && p.openPath != "" && within(abs, p.openPath) {
		// The file still belongs to the workspace, so keep its buffer,
		// unsaved edits and diff. Saving now writes within the new root.
		p.showTree = false
	} else if p.buffer != nil {
		if p.buffer.Modified() {
			p.notice = "已切换工作区，未保存的更改已关闭。"
		} else {
			p.notice = "已切换工作区。"
		}
		p.openPath = ""
		p.buffer = nil
		p.saved = nil
		p.state = nil
		p.diff = nil
		p.showDiff = false
		p.showTree = true
	} else {
		p.showTree = true
	}
	p.readBranch()
	return nil
}

// resolve turns a command or tree path into an absolute path inside the
// workspace. A symlink must not lead out of the root, so the real path is
// checked as well as the spelling.
func (p *Pane) resolve(path string) (string, error) {
	if strings.TrimSpace(path) == "" {
		return "", fmt.Errorf("files: path is required")
	}
	candidate := path
	if !filepath.IsAbs(candidate) {
		candidate = filepath.Join(p.root, candidate)
	}
	abs, err := filepath.Abs(candidate)
	if err != nil {
		return "", fmt.Errorf("files: %s: %w", path, err)
	}
	if !within(p.root, abs) {
		return "", fmt.Errorf("files: %s is outside the workspace %s", path, p.root)
	}
	realRoot, err := filepath.EvalSymlinks(p.root)
	if err != nil {
		realRoot = p.root
	}
	realPath, err := filepath.EvalSymlinks(abs)
	if err != nil {
		return "", fmt.Errorf("files: %s: %w", path, err)
	}
	if !within(realRoot, realPath) {
		return "", fmt.Errorf("files: %s is outside the workspace %s", path, p.root)
	}
	return abs, nil
}

// within reports whether path is root or below it.
func within(root, path string) bool {
	rel, err := filepath.Rel(root, path)
	if err != nil {
		return false
	}
	return rel == "." || rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

// revealPath expands every directory from the root to abs and points the
// next frame's tree at it. Cached listings along the way are dropped so a
// path created since the last frame shows.
func (p *Pane) revealPath(abs string) {
	*p.openFlag(p.root) = true
	dirs := []string{p.root}
	if rel, err := filepath.Rel(p.root, abs); err == nil && rel != "." {
		current := p.root
		for _, part := range strings.Split(rel, string(filepath.Separator)) {
			current = filepath.Join(current, part)
			info, err := os.Stat(current)
			if err != nil {
				break
			}
			if info.IsDir() {
				*p.openFlag(current) = true
				dirs = append(dirs, current)
			}
		}
	}
	for _, dir := range dirs {
		delete(p.listing, dir)
		delete(p.listErr, dir)
	}
	p.revealed = abs
	p.scrollReveal = true
}

// openFile loads path into a new editor buffer and starts a diff against the
// text on disk.
func (p *Pane) openFile(path string) error {
	data, err := p.store.Read(path)
	if err != nil {
		p.lastError = "打开失败：" + err.Error()
		return err
	}
	text := string(data)
	language := editor.LanguageFor(filepath.Base(path))
	p.openPath = path
	p.buffer = editor.NewBuffer(text)
	p.buffer.SetLanguage(language)
	p.saved = editor.NewBuffer(text)
	p.saved.SetLanguage(language)
	p.state = &editor.State{
		Buffer:     p.buffer,
		WrapGuides: []int{80, 100},
	}
	p.diff = &editor.DiffState{
		Old:         p.saved,
		New:         p.buffer,
		Layout:      editor.DiffSplit,
		Editable:    true,
		HunkActions: true,
	}
	p.showDiff = false
	p.showTree = false
	p.tab = tabFolder
	p.lastError = ""
	p.notice = ""
	return nil
}

// save writes the buffer to the open path and reports a failure in the
// pane. On success the buffer is no longer modified and the diff resets to
// the saved text, as the working tree now matches the disk.
func (p *Pane) save() {
	if p.buffer == nil || p.openPath == "" {
		return
	}
	text := p.buffer.String()
	if err := p.store.Write(p.openPath, []byte(text)); err != nil {
		p.lastError = "保存失败：" + err.Error()
		return
	}
	p.buffer.MarkSaved()
	p.lastError = ""
	p.forgetHover()
	language := editor.LanguageFor(filepath.Base(p.openPath))
	p.saved = editor.NewBuffer(text)
	p.saved.SetLanguage(language)
	if p.diff != nil {
		p.diff.Old = p.saved
	}
}

// readBranch refreshes the read-only git indicator and the branch list.
func (p *Pane) readBranch() {
	p.branch, p.hasBranch = p.store.Branch()
	p.branches = p.store.Branches()
}

// refresh clears the directory cache and rereads the branch.
func (p *Pane) refresh() {
	p.listing = make(map[string][]Entry)
	p.listErr = make(map[string]string)
	p.forgetHover()
	p.readBranch()
}
