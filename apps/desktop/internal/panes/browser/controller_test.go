package browser

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func TestFindZoomAndEval(t *testing.T) {
	p, _ := testPane(t)
	if _, err := p.NewTab("https://example.com/"); err != nil {
		t.Fatal(err)
	}
	page := activeFake(t, p)
	page.findResult = mygo.FindResult{Matches: 3, Active: 2}

	res, err := p.Find("needle", true)
	if err != nil {
		t.Fatalf("Find: %v", err)
	}
	if len(res.Matches) != 3 || res.ActiveMatch != 1 || page.lastFind != "needle" {
		t.Fatalf("find result = %+v, page = %+v", res, page)
	}

	if percent, err := p.Zoom(125); err != nil || percent != 125 || page.zoom != 1.25 {
		t.Fatalf("Zoom = %d, %v, page zoom %v", percent, err, page.zoom)
	}
	if _, err := p.Zoom(0); err == nil {
		t.Fatal("Zoom(0) succeeded")
	}

	page.evalValue = "answer"
	got, err := p.Eval("1+1")
	if err != nil || got.Value != "answer" {
		t.Fatalf("Eval = %+v, %v", got, err)
	}
}

func TestSnapshotScreenshotAndContent(t *testing.T) {
	p, _ := testPane(t)
	if _, err := p.NewTab("https://example.com/"); err != nil {
		t.Fatal(err)
	}
	page := activeFake(t, p)

	page.evalValue = map[string]any{
		"url":   "https://example.com/",
		"title": "Example",
		"elements": []any{
			map[string]any{"ref": "#go", "role": "button", "name": "Go", "tag": "button"},
		},
	}
	snap, err := p.Snapshot()
	if err != nil {
		t.Fatalf("Snapshot: %v", err)
	}
	if snap.Title != "Example" || len(snap.Elements) != 1 || snap.Elements[0].Ref != "#go" {
		t.Fatalf("snapshot = %+v", snap)
	}

	img := image.NewRGBA(image.Rect(0, 0, 4, 3))
	img.Set(0, 0, color.RGBA{R: 255, A: 255})
	var buf []byte
	{
		f, err := os.CreateTemp(t.TempDir(), "shot-*.png")
		if err != nil {
			t.Fatal(err)
		}
		if err := png.Encode(f, img); err != nil {
			t.Fatal(err)
		}
		if err := f.Close(); err != nil {
			t.Fatal(err)
		}
		buf, err = os.ReadFile(f.Name())
		if err != nil {
			t.Fatal(err)
		}
	}
	page.shot = buf
	out := filepath.Join(t.TempDir(), "out.png")
	shot, err := screenshotFromView(t, p, out)
	if err != nil {
		t.Fatalf("Screenshot: %v", err)
	}
	if shot.Width != 4 || shot.Height != 3 || shot.Path != out {
		t.Fatalf("screenshot = %+v", shot)
	}
	if _, err := os.Stat(out); err != nil {
		t.Fatalf("screenshot file: %v", err)
	}

	htmlFile := filepath.Join(t.TempDir(), "page.html")
	if err := os.WriteFile(htmlFile, []byte("<h1>local</h1>"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := p.ContentFile(htmlFile); err != nil {
		t.Fatalf("ContentFile: %v", err)
	}
	if page.html != "<h1>local</h1>" {
		t.Fatalf("html = %q", page.html)
	}
}

func TestViewShowsTabAndAddress(t *testing.T) {
	p, _ := testPane(t)
	if _, err := p.NewTab("https://example.com/path"); err != nil {
		t.Fatal(err)
	}
	tt := ui.NewTester(p.View, 1000, 700)
	for _, want := range []string{"转到", "查找"} {
		if !tt.HasText(want) {
			t.Fatalf("texts %q missing %q", tt.Texts(), want)
		}
	}
	field, ok := tt.AccessByRole(ui.RoleTextField, "")
	if !ok || field.Value != "https://example.com/path" {
		t.Fatalf("address field = %+v, %v", field, ok)
	}
	if err := tt.Click("＋"); err != nil {
		t.Fatalf("click new tab: %v", err)
	}
	tt.Frame()
	if tabs := p.Tabs(); len(tabs) != 2 {
		t.Fatalf("tabs after clicking + = %+v", tabs)
	}
	if !tt.HasText("新标签页") {
		t.Fatalf("texts %q missing blank tab", tt.Texts())
	}
}

func TestSQLiteStorePersistsHistoryAndDownloads(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "browser.db")
	store, err := openSQLiteStore(dbPath)
	if err != nil {
		t.Fatalf("openSQLiteStore: %v", err)
	}
	defer store.Close()
	ctx := context.Background()

	now := time.Now().UTC().Truncate(time.Millisecond)
	if err := store.RecordVisit(ctx, protocol.HistoryEntry{Url: "https://example.com/", Title: "", VisitedAt: now}); err != nil {
		t.Fatalf("RecordVisit: %v", err)
	}
	if err := store.UpdateTitle(ctx, "https://example.com/", "Example"); err != nil {
		t.Fatalf("UpdateTitle: %v", err)
	}
	history, err := store.History(ctx, 10)
	if err != nil || len(history) != 1 || history[0].Title != "Example" {
		t.Fatalf("History = %+v, %v", history, err)
	}
	if err := store.ClearHistory(ctx); err != nil {
		t.Fatalf("ClearHistory: %v", err)
	}
	if history, _ := store.History(ctx, 10); len(history) != 0 {
		t.Fatalf("history after clear = %+v", history)
	}

	if err := store.RecordDownload(ctx, Download{Url: "https://example.com/f", Path: "/tmp/f", At: now}); err != nil {
		t.Fatalf("RecordDownload: %v", err)
	}
	downloads, err := store.Downloads(ctx, 10)
	if err != nil || len(downloads) != 1 || downloads[0].Path != "/tmp/f" {
		t.Fatalf("Downloads = %+v, %v", downloads, err)
	}
}

func TestScreenshotDefaultPath(t *testing.T) {
	p, _ := testPane(t)
	if _, err := p.NewTab("https://example.com/"); err != nil {
		t.Fatal(err)
	}
	page := activeFake(t, p)
	img := image.NewRGBA(image.Rect(0, 0, 1, 1))
	var path string
	{
		f, err := os.CreateTemp(t.TempDir(), "shot-*.png")
		if err != nil {
			t.Fatal(err)
		}
		path = f.Name()
		if err := png.Encode(f, img); err != nil {
			t.Fatal(err)
		}
		if err := f.Close(); err != nil {
			t.Fatal(err)
		}
	}
	page.shot, _ = os.ReadFile(path)
	shot, err := screenshotFromView(t, p, "")
	if err != nil {
		t.Fatalf("Screenshot default: %v", err)
	}
	if !filepath.IsAbs(shot.Path) || filepath.Ext(shot.Path) != ".png" {
		t.Fatalf("screenshot path = %q", shot.Path)
	}
	if _, err := os.Stat(shot.Path); err != nil {
		t.Fatalf("screenshot file: %v", err)
	}
}

func TestDownloadPathIsUnique(t *testing.T) {
	p, _ := testPane(t)
	first, err := p.downloadPath("../evil.bin")
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Base(first) != "evil.bin" {
		t.Fatalf("download path = %q", first)
	}
	if err := os.WriteFile(first, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	second, err := p.downloadPath("../evil.bin")
	if err != nil {
		t.Fatal(err)
	}
	if second == first {
		t.Fatalf("duplicate download path %q", first)
	}
}

func TestFindInPageThroughView(t *testing.T) {
	p, _ := testPane(t)
	if _, err := p.NewTab("https://example.com/"); err != nil {
		t.Fatal(err)
	}
	page := activeFake(t, p)
	page.findResult = mygo.FindResult{Matches: 2, Active: 1}
	p.findOpen = true
	p.findQuery = "needle"
	tt := ui.NewTester(p.View, 1000, 700)
	tt.Frame()
	if page.lastFind != "needle" {
		t.Fatalf("last find = %q", page.lastFind)
	}
	if p.findMatches != 2 {
		t.Fatalf("find matches = %d", p.findMatches)
	}
}

func TestNoWindowNoTab(t *testing.T) {
	p := New()
	if _, err := p.NewTab(""); !errors.Is(err, ErrNoWindow) {
		t.Fatalf("NewTab without window = %v", err)
	}
	if _, err := p.Navigate("https://example.com/"); !errors.Is(err, ErrNoTab) {
		t.Fatalf("Navigate without tab = %v", err)
	}
	if _, err := p.Zoom(100); !errors.Is(err, ErrNoTab) {
		t.Fatalf("Zoom without tab = %v", err)
	}
}

func TestControllerSurface(t *testing.T) {
	p, _ := testPane(t)
	var c Controller = p
	if _, err := c.NewTab("https://example.com/"); err != nil {
		t.Fatalf("NewTab: %v", err)
	}
	if _, err := c.Find("x", true); err != nil {
		t.Fatalf("Find: %v", err)
	}
	if _, err := c.Snapshot(); err != nil {
		t.Fatalf("Snapshot: %v", err)
	}
	if _, err := c.History(10); err != nil {
		t.Fatalf("History: %v", err)
	}
	if _, err := c.Downloads(10); err != nil {
		t.Fatalf("Downloads: %v", err)
	}
	if err := c.CloseTab(p.Tabs()[0].Id); err != nil {
		t.Fatalf("CloseTab: %v", err)
	}
}

func TestInvalidSelectorFails(t *testing.T) {
	p, _ := testPane(t)
	if _, err := p.NewTab("https://example.com/"); err != nil {
		t.Fatal(err)
	}
	if err := p.Click(""); err == nil {
		t.Fatal("Click empty selector succeeded")
	}
	if err := p.Fill("", "x"); err == nil {
		t.Fatal("Fill empty selector succeeded")
	}
	if err := p.Press(""); err == nil {
		t.Fatal("Press empty key succeeded")
	}
}

type shotResult struct {
	shot protocol.Screenshot
	err  error
}

func screenshotFromView(t *testing.T, p *Pane, output string) (protocol.Screenshot, error) {
	t.Helper()
	done := make(chan shotResult, 1)
	go func() {
		shot, err := p.Screenshot(output)
		done <- shotResult{shot: shot, err: err}
	}()
	tt := ui.NewTester(p.View, 1000, 700)
	deadline := time.After(3 * time.Second)
	ticker := time.NewTicker(10 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case res := <-done:
			return res.shot, res.err
		case <-ticker.C:
			tt.Frame()
		case <-deadline:
			t.Fatal("screenshot did not return while frames ran")
		}
	}
}

func TestScreenshotWaitsForView(t *testing.T) {
	p, _ := testPane(t)
	if _, err := p.NewTab("https://example.com/"); err != nil {
		t.Fatal(err)
	}
	page := activeFake(t, p)
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	page.shot = buf.Bytes()
	done := make(chan shotResult, 1)
	go func() {
		shot, err := p.Screenshot("")
		done <- shotResult{shot: shot, err: err}
	}()
	select {
	case res := <-done:
		t.Fatalf("Screenshot returned without a UI frame: %+v", res)
	case <-time.After(30 * time.Millisecond):
	}
	tt := ui.NewTester(p.View, 1000, 700)
	deadline := time.After(3 * time.Second)
	ticker := time.NewTicker(10 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case res := <-done:
			if res.err != nil {
				t.Fatalf("Screenshot: %v", res.err)
			}
			if page.screenshotCalls == 0 {
				t.Fatal("page screenshot was not called from a frame")
			}
			return
		case <-ticker.C:
			tt.Frame()
		case <-deadline:
			t.Fatal("screenshot never completed")
		}
	}
}
