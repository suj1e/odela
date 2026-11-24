package shell

import (
	"testing"

	"github.com/egoist/mygo/ui"
)

func TestPanelMaximizeCloseAllAndReopen(t *testing.T) {
	s, _, _, _ := newTestShell()
	tt := ui.NewTester(s.View, 1200, 800)
	if err := tt.Click("Panel"); err != nil {
		t.Fatalf("open panel: %v", err)
	}
	if err := tt.Click("添加标签页"); err != nil {
		t.Fatalf("open add menu: %v", err)
	}
	if err := tt.Click("文件"); err != nil {
		t.Fatalf("open files: %v", err)
	}
	tt.Frame()

	if err := tt.Click("面板操作"); err != nil {
		t.Fatalf("open panel actions: %v", err)
	}
	if err := tt.Click("最大化面板"); err != nil {
		t.Fatalf("maximize: %v", err)
	}
	tt.Frame()
	if s.Maximized != "files" {
		t.Fatalf("maximized = %q, want files", s.Maximized)
	}
	if tt.HasText("odela · OMP") {
		t.Fatalf("chat still drawn while maximized: %q", tt.Texts())
	}
	if !tt.HasText("content files") {
		t.Fatalf("maximized files missing: %q", tt.Texts())
	}

	tt.Key(0, ui.KeyEscape)
	tt.Frame()
	if s.Maximized != "" {
		t.Fatalf("Escape left %q maximized", s.Maximized)
	}
	if !tt.HasText("odela · OMP") {
		t.Fatalf("chat not restored: %q", tt.Texts())
	}

	if err := tt.Click("面板操作"); err != nil {
		t.Fatalf("open panel actions: %v", err)
	}
	if err := tt.Click("关闭所有标签页"); err != nil {
		t.Fatalf("close all: %v", err)
	}
	tt.Frame()
	if s.Registry.IsVisible("files") || s.panels[panelRight].open {
		t.Fatalf("panel after close all: visible=%v open=%v", s.Registry.IsVisible("files"), s.panels[panelRight].open)
	}
	if _, ok := s.Registry.Pane("files"); !ok {
		t.Fatal("files unregistered by close all")
	}
	if got := s.Registry.FocusedID(); got != "chat" {
		t.Fatalf("focused after close all = %q, want chat", got)
	}
	if !s.OpenPanelTab("files") {
		t.Fatal("closed files could not be reopened")
	}
	if !s.panels[panelRight].open || !s.Registry.IsVisible("files") {
		t.Fatal("reopened files missing")
	}
}
