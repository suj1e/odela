package desktop

import (
	"context"
	"errors"
	"path/filepath"
	"testing"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/panes/chat"
	"github.com/suj1e/odela/apps/desktop/internal/settings"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

func TestLiveStatusReachesSidebar(t *testing.T) {
	store := settings.NewStore(filepath.Join(t.TempDir(), "settings.json"))
	app, err := New(Options{
		SkipOnboarding: true,
		SettingsStore:  store,
		Root:           t.TempDir(),
		Connect: func(context.Context) (client.CoreClient, error) {
			return nil, errors.New("core down")
		},
		DisableControl: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()

	app.liveState.Store(int32(chat.StatusWorking))
	app.applyLiveState()
	if got := app.Shell().Session.State; got != shell.SessionWorking {
		t.Fatalf("session state = %q, want working", got)
	}
	space, ok := app.currentSpace()
	if !ok || space.State != shell.SessionWorking {
		t.Fatalf("space = %+v", space)
	}
	app.liveState.Store(int32(chat.StatusDone))
	app.applyLiveState()
	if got := app.Shell().Session.State; got != shell.SessionDone {
		t.Fatalf("session state = %q, want done", got)
	}
}

func TestModelTitleNamesDefaultSession(t *testing.T) {
	store := settings.NewStore(filepath.Join(t.TempDir(), "settings.json"))
	app, err := New(Options{
		SkipOnboarding: true,
		SettingsStore:  store,
		Root:           t.TempDir(),
		Connect: func(context.Context) (client.CoreClient, error) {
			return nil, errors.New("core down")
		},
		DisableControl: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()
	if len(app.spaces) == 0 {
		t.Fatal("no space")
	}
	space := &app.spaces[0]
	space.Path = "/tmp/odela"
	space.Name = sessionLabel(space.Path)
	app.activeSpace = space.ID
	app.shell.SetSpaces(app.spaces, app.activeSpace)

	app.liveTitle.Store(&titleResult{spaceID: space.ID, title: "Fix sidebar layout"})
	app.applyLiveTitle()
	if got := app.spaces[0].Name; got != "Fix sidebar layout" {
		t.Fatalf("auto title = %q", got)
	}

	app.spaces[0].Name = "manual"
	app.liveTitle.Store(&titleResult{spaceID: space.ID, title: "other title"})
	app.applyLiveTitle()
	if got := app.spaces[0].Name; got != "manual" {
		t.Fatalf("manual title overwritten: %q", got)
	}
}

func TestLiveSessionUpdateReachesSpace(t *testing.T) {
	store := settings.NewStore(filepath.Join(t.TempDir(), "settings.json"))
	app, err := New(Options{
		SkipOnboarding: true,
		SettingsStore:  store,
		Root:           t.TempDir(),
		Connect: func(context.Context) (client.CoreClient, error) {
			return nil, errors.New("core down")
		},
		DisableControl: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()
	if len(app.spaces) == 0 {
		t.Fatal("no space")
	}
	space := &app.spaces[0]
	space.Path = "/tmp/odela"
	space.Name = sessionLabel(space.Path)
	app.activeSpace = space.ID
	app.shell.SetSpaces(app.spaces, app.activeSpace)

	app.liveSession.Store(&chat.SessionUpdate{
		Title: "Harness title", Model: "magpie/example", Thinking: "max",
	})
	app.applyLiveSession()
	if got := app.spaces[0].Name; got != "Harness title" {
		t.Fatalf("space title = %q", got)
	}
	if app.shell.Session.Model != "magpie/example" || app.shell.Session.Thinking != "max" {
		t.Fatalf("session meta = %q/%q", app.shell.Session.Model, app.shell.Session.Thinking)
	}

	app.spaces[0].Name = "manual"
	app.liveSession.Store(&chat.SessionUpdate{Title: "late title"})
	app.applyLiveSession()
	if got := app.spaces[0].Name; got != "manual" {
		t.Fatalf("manual rename overwritten: %q", got)
	}
}

func TestTitleOutputAndNormalization(t *testing.T) {
	out := []byte(`{"type":"message_update","delta":"Working..."}
{"type":"message_end","message":{"role":"assistant","content":[{"type":"text","text":"Fix sidebar layout\n"}]}}
`)
	if got := parseTitleOutput(out); got != "Fix sidebar layout" {
		t.Fatalf("title = %q", got)
	}
	if got := normalizeTitle("\"Title: fix sidebar\""); got != "fix sidebar" {
		t.Fatalf("normalized title = %q", got)
	}
}

func TestTitleValidationRejectsMetaOutput(t *testing.T) {
	if validTitle("Coding session title request") || validTitle("Session title request") {
		t.Fatal("meta title accepted")
	}
	if !validTitle("Fix sidebar folder grouping") || !validTitle("修复侧边栏分组") || !validTitle("Fix session titles") {
		t.Fatal("real title rejected")
	}
}
