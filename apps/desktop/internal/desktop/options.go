package desktop

import (
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/control"
	"github.com/suj1e/odela/apps/desktop/internal/onboarding"
	"github.com/suj1e/odela/apps/desktop/internal/settings"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// Options configure New and Run. Zero values load the platform paths and probe
// the real core.
type Options struct {
	SettingsStore   *settings.Store
	OnboardingStore *onboarding.Store
	SkipOnboarding  bool
	SkipSettings    bool

	// SessionID is the core session to attach. Empty reads ODELA_SESSION_ID,
	// then the persisted last-session state when SessionState is set.
	SessionID string
	// SessionState persists the last session id across launches. Run sets the
	// default store; tests use NewSessionStore.
	SessionState *SessionStore
	// SpacesStore persists spaces and the active one. Run sets the default.
	SpacesStore *SpaceStore
	// ChooseFolder picks a directory for Add space. Tests replace the native
	// dialog; nil opens mygo.Dialog.
	ChooseFolder func() (string, error)
	// Root is the files and terminal working directory. Empty uses the
	// process working directory.
	Root string

	Connect ConnectFunc
	// FakeCore forces the fake client; tests and ODELA_FAKE=1 use it.
	FakeCore bool
	// Launcher starts core when Connect fails; tests replace it.
	Launcher   Launcher
	LaunchWait time.Duration

	// Browser, Files and Terminal override the built-in panes in tests.
	Browser  BrowserPane
	Files    shell.Pane
	Terminal shell.Pane

	// ControlPaths overrides the control endpoint; DisableControl skips it.
	ControlPaths   control.Paths
	DisableControl bool
}
