package shell

import (
	"testing"

	"github.com/egoist/mygo/ui"
)

func TestPanelMovesToLeftAndTop(t *testing.T) {
	s, _, _, _ := newTestShell()
	tt := ui.NewTester(s.View, 1200, 800)
	tt.Frame()
	if !s.OpenPanelTab("files") {
		t.Fatal("open files")
	}
	tt.Frame()

	if err := tt.Click("面板操作"); err != nil {
		t.Fatalf("open actions: %v", err)
	}
	if err := tt.Click("移到左侧"); err != nil {
		t.Fatalf("move left: %v", err)
	}
	tt.Frame()
	if !s.panels[panelLeft].open || s.panels[panelLeft].active != "files" || s.panels[panelRight].open {
		t.Fatalf("left state: open=%v active=%q right=%v", s.panels[panelLeft].open, s.panels[panelLeft].active, s.panels[panelRight].open)
	}
	if !tt.HasText("content files") {
		t.Fatalf("left files missing: %q", tt.Texts())
	}

	if err := tt.Click("面板操作"); err != nil {
		t.Fatalf("open left actions: %v", err)
	}
	if err := tt.Click("移到上方"); err != nil {
		t.Fatalf("move top: %v", err)
	}
	tt.Frame()
	if !s.panels[panelTop].open || s.panels[panelTop].active != "files" || s.panels[panelLeft].open {
		t.Fatalf("top state: open=%v active=%q left=%v", s.panels[panelTop].open, s.panels[panelTop].active, s.panels[panelLeft].open)
	}
	if !tt.HasText("content files") {
		t.Fatalf("top files missing: %q", tt.Texts())
	}
}
