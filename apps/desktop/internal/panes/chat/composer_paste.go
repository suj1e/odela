package chat

import (
	"strings"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"
)

// SetClipboardReader replaces the system clipboard reader, for tests.
func (p *Pane) SetClipboardReader(fn func() ([]byte, []string)) {
	p.mu.Lock()
	p.clipboard = fn
	p.mu.Unlock()
}

// defaultClipboardReader returns a PNG image or local files from the
// clipboard. The editor's own paste only carries text, so an image copied as
// an image (a screenshot, "copy image") arrives here instead.
func defaultClipboardReader() ([]byte, []string) {
	if data := mygo.Clipboard.ReadImage(); len(data) > 0 {
		return data, nil
	}
	files, err := mygo.Clipboard.ReadFiles()
	if err != nil {
		return nil, nil
	}
	return nil, files
}

// pasteKey reports whether the key is a paste shortcut. On macOS the Edit
// menu takes Command+V before the window sees it, and the command path in
// composerInput handles that; Windows and Linux deliver the key first.
func pasteKey(ev ui.InputEvent) bool {
	if ev.Kind != ui.InputKeyDown {
		return false
	}
	if ev.Key == ui.KeyV && ev.Mods&ui.Cmd != 0 {
		return true
	}
	return ev.Key == ui.KeyInsert && ev.Mods&ui.Shift != 0 && ev.Mods&ui.Cmd == 0
}

// pasteClipboard attaches images from the clipboard to the draft and reports
// whether it took the paste. It leaves text-only and file-only clipboards to
// the editor, which pastes their text.
func (p *Pane) pasteClipboard() bool {
	p.mu.Lock()
	read := p.clipboard
	p.mu.Unlock()
	if read == nil {
		read = defaultClipboardReader
	}
	data, files := read()
	if len(data) > 0 {
		if image, ok := promptImageFromBytes(data, ".png"); ok {
			p.appendImage(image)
			return true
		}
	}
	images := imageFiles(files)
	if len(images) == 0 {
		return false
	}
	p.attachPaths(images)
	return true
}

func imageFiles(paths []string) []string {
	var images []string
	for _, path := range paths {
		if strings.TrimSpace(path) != "" && isImagePath(path) {
			images = append(images, path)
		}
	}
	return images
}

// appendImage adds an image to the strip and points the draft at it.
func (p *Pane) appendImage(image promptImage) {
	p.mu.Lock()
	p.images = append(p.images, image)
	p.prompt = appendImageRef(p.prompt, len(p.images))
	p.mu.Unlock()
	p.requestFrame()
}
