package desktop

import (
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

func TestPaletteScore(t *testing.T) {
	if got := paletteScore("pal", "Open Command Palette"); got < 0 {
		t.Fatalf("score = %d, want match", got)
	}
	if got := paletteScore("xyz", "Open Command Palette"); got >= 0 {
		t.Fatalf("score = %d, want no match", got)
	}
	if got := paletteScore("", "anything"); got != 0 {
		t.Fatalf("empty score = %d, want 0", got)
	}
}

func TestPaletteItemsIncludeActionsAndSpaces(t *testing.T) {
	app := &App{spaces: []shell.Space{{ID: "s1", Name: "odela", Path: "/work/odela", State: shell.SessionWorking}}}
	items := app.paletteItems()
	if len(items) < 2 {
		t.Fatalf("items = %d", len(items))
	}
	var actionFound, sessionFound bool
	for _, item := range items {
		if item.kind == "action" && item.label != "" {
			actionFound = true
		}
		if item.kind == "session" && item.label == "odela" {
			sessionFound = true
		}
	}
	if !actionFound || !sessionFound {
		t.Fatalf("items = %+v", items)
	}
}

func TestPaletteShortcutOpensAndSearchFindsSettings(t *testing.T) {
	i18n.SetLanguage(i18n.ZH)
	t.Cleanup(func() { i18n.SetLanguage(i18n.ZH) })
	app, err := New(Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		FakeCore:       true,
		Root:           t.TempDir(),
		DisableControl: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()
	tt := ui.NewTester(app.View, 1000, 700)
	tt.Frame()
	tt.Key(ui.Cmd|ui.Shift, ui.KeyP)
	tt.Frame()
	if !tt.HasText("打开命令面板") {
		t.Fatalf("palette did not open: %q", tt.Texts())
	}
	tt.Type("设置")
	tt.Frame()
	if !tt.HasText("打开设置") {
		t.Fatalf("settings action missing: %q", tt.Texts())
	}
	if err := tt.Click("打开设置"); err != nil {
		t.Fatalf("run action: %v", err)
	}
	tt.Frame()
	if !app.showSettings {
		t.Fatal("settings did not open")
	}
}
