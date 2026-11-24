package chat

import (
	"bytes"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"
)

func testPNG(t *testing.T) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	img.Set(0, 0, color.RGBA{R: 220, G: 40, A: 255})
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatalf("encode png: %v", err)
	}
	return buf.Bytes()
}

// A screenshot on the clipboard used to paste nothing: the editor's Paste
// command reads text only. The composer takes the image before the editor.
func TestComposerPasteAttachesClipboardImage(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	data := testPNG(t)
	pane.SetClipboardReader(func() ([]byte, []string) { return data, nil })
	pane.setComposerText("look")

	event := ui.InputEvent{Kind: ui.InputCommand, Text: "paste"}
	if !pane.composerInput(event) {
		t.Fatal("image paste was not consumed")
	}

	pane.mu.Lock()
	images := append([]promptImage(nil), pane.images...)
	prompt := pane.prompt
	pane.mu.Unlock()
	if len(images) != 1 {
		t.Fatalf("images = %d, want 1", len(images))
	}
	if images[0].mime != "image/png" {
		t.Fatalf("mime = %q, want image/png", images[0].mime)
	}
	if images[0].bitmap == nil {
		t.Fatal("image has no bitmap")
	}
	if !strings.Contains(prompt, "#1") {
		t.Fatalf("prompt %q has no #1 ref", prompt)
	}
}

// Windows and Linux deliver Ctrl+V as a key before the editor's keymap runs;
// the composer takes the image there too instead of letting the editor paste
// an empty text clipboard.
func TestComposerPasteShortcutAttachesClipboardImage(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	data := testPNG(t)
	pane.SetClipboardReader(func() ([]byte, []string) { return data, nil })
	pane.setComposerText("shot")

	event := ui.InputEvent{Kind: ui.InputKeyDown, Key: ui.KeyV, Mods: ui.Cmd}
	if !pane.composerInput(event) {
		t.Fatal("paste shortcut with image was not consumed")
	}
	pane.mu.Lock()
	defer pane.mu.Unlock()
	if len(pane.images) != 1 {
		t.Fatalf("images = %d, want 1", len(pane.images))
	}
	if !strings.Contains(pane.prompt, "#1") {
		t.Fatalf("prompt %q has no #1 ref", pane.prompt)
	}
}

func TestComposerPasteShortcutLeavesTextToEditor(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.SetClipboardReader(func() ([]byte, []string) { return nil, nil })
	pane.setComposerText("draft")

	event := ui.InputEvent{Kind: ui.InputKeyDown, Key: ui.KeyV, Mods: ui.Cmd}
	if pane.composerInput(event) {
		t.Fatal("text paste shortcut was consumed by the composer")
	}
}

// A clipboard with only text stays the editor's: the composer leaves the
// paste unhandled, so the editor inserts the text as before.
func TestComposerPasteLeavesTextToEditor(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.SetClipboardReader(func() ([]byte, []string) { return nil, nil })
	pane.setComposerText("draft")

	event := ui.InputEvent{Kind: ui.InputCommand, Text: "paste"}
	if pane.composerInput(event) {
		t.Fatal("text paste was consumed by the composer")
	}
	pane.mu.Lock()
	defer pane.mu.Unlock()
	if len(pane.images) != 0 {
		t.Fatalf("images = %d, want 0", len(pane.images))
	}
	if pane.prompt != "draft" {
		t.Fatalf("prompt = %q, want draft unchanged", pane.prompt)
	}
}

// Copying image files in the file manager also attaches them.
func TestComposerPasteAttachesImageFiles(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	dir := t.TempDir()
	path := filepath.Join(dir, "shot.png")
	if err := os.WriteFile(path, testPNG(t), 0o600); err != nil {
		t.Fatalf("write png: %v", err)
	}
	pane.SetClipboardReader(func() ([]byte, []string) { return nil, []string{path} })

	if !pane.composerInput(ui.InputEvent{Kind: ui.InputCommand, Text: "paste"}) {
		t.Fatal("image file paste was not consumed")
	}
	pane.mu.Lock()
	defer pane.mu.Unlock()
	if len(pane.images) != 1 {
		t.Fatalf("images = %d, want 1", len(pane.images))
	}
	if !strings.Contains(pane.prompt, "#1") {
		t.Fatalf("prompt %q has no #1 ref", pane.prompt)
	}
}

// Non-image files and unknown commands never take the paste key from the
// editor.
func TestComposerPasteIgnoresOtherClipboards(t *testing.T) {
	pane := New(&captureClient{}, "s")
	defer pane.Close()
	pane.SetClipboardReader(func() ([]byte, []string) { return nil, []string{"/tmp/notes.txt"} })

	if pane.composerInput(ui.InputEvent{Kind: ui.InputCommand, Text: "paste"}) {
		t.Fatal("non-image file paste was consumed")
	}
	if pane.composerInput(ui.InputEvent{Kind: ui.InputCommand, Text: "copy"}) {
		t.Fatal("copy was consumed")
	}
}
