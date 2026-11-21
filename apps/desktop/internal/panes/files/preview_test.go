package files

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"
)

func TestStorePreviewCapsAndDetects(t *testing.T) {
	root := t.TempDir()
	textPath := filepath.Join(root, "a.go")
	writeFile(t, textPath, "package main\n\nfunc main() {}\n")

	store := NewStore(root)
	sample, err := store.Preview(textPath)
	if err != nil {
		t.Fatalf("Preview: %v", err)
	}
	if sample.Text != "package main\n\nfunc main() {}\n" || sample.Binary || sample.Truncated {
		t.Fatalf("Preview = %+v, want the whole text file", sample)
	}
	if sample.Size != int64(len(sample.Text)) {
		t.Fatalf("Size = %d, want %d", sample.Size, len(sample.Text))
	}

	largePath := filepath.Join(root, "large.txt")
	if err := os.WriteFile(largePath, []byte(strings.Repeat("a", PreviewLimit+10)), 0o644); err != nil {
		t.Fatal(err)
	}
	sample, err = store.Preview(largePath)
	if err != nil {
		t.Fatalf("Preview large: %v", err)
	}
	if len(sample.Text) != PreviewLimit || !sample.Truncated {
		t.Fatalf("large Preview text = %d bytes, truncated %v; want %d, true",
			len(sample.Text), sample.Truncated, PreviewLimit)
	}
	if sample.Size != int64(PreviewLimit+10) {
		t.Fatalf("large Size = %d, want %d", sample.Size, PreviewLimit+10)
	}

	binaryPath := filepath.Join(root, "b.bin")
	if err := os.WriteFile(binaryPath, []byte{0, 1, 2, 3, 0xff}, 0o644); err != nil {
		t.Fatal(err)
	}
	sample, err = store.Preview(binaryPath)
	if err != nil {
		t.Fatalf("Preview binary: %v", err)
	}
	if !sample.Binary {
		t.Fatalf("Preview binary = %+v, want Binary", sample)
	}

	missing := filepath.Join(root, "missing.txt")
	if _, err := store.Preview(missing); err == nil || !strings.Contains(err.Error(), missing) {
		t.Fatalf("Preview missing = %v, want an error naming the path", err)
	}
}

// previewLayout puts the pane in a 400px card at the window's right, as the
// dock does, so a hover card has room on its left.
func previewLayout(p *Pane) func(c *ui.Context) {
	return func(c *ui.Context) {
		ui.Row(c).Fill().Children(func() {
			ui.Spacer(c).Grow(1)
			ui.Column(c).Width(400).FillHeight().Children(func() { p.View(c) })
		})
	}
}

func TestHoverShowsReadOnlyPreview(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "a.txt"), "hello hover\nsecond line\n")

	p := New(Config{Root: root})
	tester := ui.NewTester(previewLayout(p), 900, 640)
	tester.Frame()

	rect, ok := tester.Find("a.txt")
	if !ok {
		t.Fatalf("file row must show; texts: %v", tester.Texts())
	}
	tester.Move(rect.X+rect.W/2, rect.Y+rect.H/2)
	tester.Frame()

	if p.hoverPath != filepath.Join(root, "a.txt") {
		t.Fatalf("hoverPath = %q, want the file", p.hoverPath)
	}
	if !tester.HasText("hello hover") {
		t.Fatalf("hover card must show the first lines; texts: %v", tester.Texts())
	}
	if !tester.HasText("second line") {
		t.Fatalf("hover card must show more than one line; texts: %v", tester.Texts())
	}

	tester.Move(880, 620)
	tester.Frame()
	if tester.HasText("hello hover") {
		t.Fatalf("the card must go as the pointer leaves; texts: %v", tester.Texts())
	}
}

func TestPreviewActionOpensCenteredModalAndCloses(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "a.go"), "package main\n\nfunc main() {}\n")

	p := New(Config{Root: root})
	tester := ui.NewTester(previewLayout(p), 900, 700)
	tester.Frame()

	rect, ok := tester.Find("a.go")
	if !ok {
		t.Fatalf("file row must show; texts: %v", tester.Texts())
	}
	tester.Move(rect.X+rect.W/2, rect.Y+rect.H/2)
	tester.Frame()
	if _, ok := tester.Find("预览"); !ok {
		t.Fatalf("a hovered row must offer preview; texts: %v", tester.Texts())
	}

	if err := tester.Click("预览"); err != nil {
		t.Fatalf("click preview: %v", err)
	}
	tester.Frame()
	if !p.previewOpen || p.previewData == nil {
		t.Fatalf("preview modal must open, open=%v data=%v", p.previewOpen, p.previewData)
	}
	if p.buffer != nil {
		t.Fatal("the preview action must not open the editor")
	}
	for _, text := range []string{"a.go", "Go", "package main", "关闭"} {
		if !tester.HasText(text) {
			t.Fatalf("preview modal must show %q; texts: %v", text, tester.Texts())
		}
	}

	if err := tester.Click("关闭"); err != nil {
		t.Fatalf("click close: %v", err)
	}
	tester.Frame()
	if p.previewOpen {
		t.Fatal("close must dismiss the preview modal")
	}
	if _, ok := tester.Find("关闭"); ok {
		t.Fatalf("the preview modal must go; texts: %v", tester.Texts())
	}
}

func TestClickingFileRowStillOpensTheEditor(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "a.txt")
	writeFile(t, path, "hello\n")

	p := New(Config{Root: root})
	tester := ui.NewTester(previewLayout(p), 900, 640)
	tester.Frame()

	rect, ok := tester.Find("a.txt")
	if !ok {
		t.Fatalf("file row must show; texts: %v", tester.Texts())
	}
	tester.Move(rect.X+rect.W/2, rect.Y+rect.H/2)
	tester.Frame()

	if err := tester.Click("a.txt"); err != nil {
		t.Fatalf("click file row: %v", err)
	}
	tester.Frame()
	if p.buffer == nil || p.openPath != path {
		t.Fatalf("row click must open the editor, buffer=%v path=%q", p.buffer != nil, p.openPath)
	}
	if p.previewOpen {
		t.Fatal("a row click must not open the preview modal")
	}
}

func TestPreviewShowsLargeFileCapped(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "large.txt"),
		[]byte(strings.Repeat("line\n", PreviewLimit)), 0o644); err != nil {
		t.Fatal(err)
	}

	p := New(Config{Root: root})
	tester := ui.NewTester(previewLayout(p), 900, 640)
	tester.Frame()
	rect, ok := tester.Find("large.txt")
	if !ok {
		t.Fatalf("file row must show; texts: %v", tester.Texts())
	}
	tester.Move(rect.X+rect.W/2, rect.Y+rect.H/2)
	tester.Frame()

	if !tester.HasText("仅显示前") {
		t.Fatalf("a large file must say it is capped; texts: %v", tester.Texts())
	}
	if p.hoverData == nil || !p.hoverData.truncated || len(p.hoverData.text) > PreviewLimit {
		t.Fatalf("hover preview = %+v, want a truncated capped sample", p.hoverData)
	}
}

func TestPreviewShowsBinaryFileReadably(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "b.bin"), []byte{0, 1, 2, 3, 0xff}, 0o644); err != nil {
		t.Fatal(err)
	}

	p := New(Config{Root: root})
	tester := ui.NewTester(previewLayout(p), 900, 640)
	tester.Frame()
	rect, ok := tester.Find("b.bin")
	if !ok {
		t.Fatalf("file row must show; texts: %v", tester.Texts())
	}
	tester.Move(rect.X+rect.W/2, rect.Y+rect.H/2)
	tester.Frame()

	if !tester.HasText("二进制文件") {
		t.Fatalf("a binary file must be readable in the card; texts: %v", tester.Texts())
	}
}
