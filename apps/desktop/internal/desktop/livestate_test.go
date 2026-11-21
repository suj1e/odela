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
