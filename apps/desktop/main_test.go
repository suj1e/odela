package main

import (
	"context"
	"errors"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/desktop"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func newTestApp(t *testing.T) *desktop.App {
	t.Helper()
	app, err := desktop.New(desktop.Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		FakeCore:       true,
		Root:           t.TempDir(),
		Connect: func(ctx context.Context) (client.CoreClient, error) {
			return nil, errors.New("no core in test")
		},
	})
	if err != nil {
		t.Fatalf("desktop.New: %v", err)
	}
	return app
}

func TestShellShowsPaneList(t *testing.T) {
	a := newTestApp(t)
	a.Shell().Tab = "spaces"
	tt := ui.NewTester(a.View, 1120, 720)

	for _, title := range []string{"Panel", "SPACES"} {
		if !tt.HasText(title) {
			t.Fatalf("texts %q missing %q", tt.Texts(), title)
		}
	}

	infos := a.Shell().Registry.Infos()
	if len(infos) != 5 {
		t.Fatalf("panes = %d, want 6", len(infos))
	}
	want := []protocol.PaneKind{
		protocol.PaneKindChat,
		protocol.PaneKindBrowser,
		protocol.PaneKindFiles,
		protocol.PaneKindTerminal,
		protocol.PaneKindSubagents,
	}
	for i, info := range infos {
		if info.Kind != want[i] {
			t.Errorf("pane %d kind = %q, want %q", i, info.Kind, want[i])
		}
		wantVisible := info.Kind == protocol.PaneKindChat
		if info.Visible != wantVisible {
			t.Errorf("pane %d %q visible = %v, want %v", i, info.Id, info.Visible, wantVisible)
		}
	}
}

func TestShellFocusAndVisibility(t *testing.T) {
	a := newTestApp(t)
	tt := ui.NewTester(a.View, 1120, 720)

	if got := a.Shell().Registry.FocusedID(); got != "chat" {
		t.Fatalf("focused = %q, want chat", got)
	}

	if err := tt.Click("Panel"); err != nil {
		t.Fatalf("open panel: %v", err)
	}
	if err := tt.Click("添加标签页"); err != nil {
		t.Fatalf("open add menu: %v", err)
	}
	if err := tt.Click("浏览器"); err != nil {
		t.Fatalf("click browser: %v", err)
	}
	tt.Frame()
	if got := a.Shell().Registry.FocusedID(); got != "browser" {
		t.Fatalf("after click focused = %q, want browser", got)
	}
	if !tt.HasText("浏览器尚未就绪") {
		t.Fatalf("texts %q missing browser content", tt.Texts())
	}

	if !a.Shell().SetVisible("browser", false) {
		t.Fatal("hide browser failed")
	}
	if a.Shell().Registry.FocusedID() != "chat" {
		t.Fatalf("focused after hiding browser = %q, want chat", a.Shell().Registry.FocusedID())
	}
	tt.Frame()
	if tt.HasText("浏览器尚未就绪") {
		t.Fatalf("hidden browser still rendered: %q", tt.Texts())
	}
}

func TestShellRendersFakeTurn(t *testing.T) {
	a := newTestApp(t)
	tt := ui.NewTester(a.View, 1120, 720)

	for _, want := range []string{
		"你好，我是 odela 的 fake 客户端",
		"read",
		"允许读取工作区文件吗？",
		"completed",
	} {
		if !tt.HasText(want) {
			t.Fatalf("texts %q missing fake turn text %q", tt.Texts(), want)
		}
	}
}
