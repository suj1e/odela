// Package desktop wires the MyGo application: settings, core connection,
// panes, window and the local control server.
package desktop

import (
	"context"
	"errors"
	"fmt"
	"log"
	"os"
	"sync"
	"sync/atomic"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/control"
	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/onboarding"
	"github.com/suj1e/odela/apps/desktop/internal/panes/browser"
	"github.com/suj1e/odela/apps/desktop/internal/panes/chat"
	"github.com/suj1e/odela/apps/desktop/internal/panes/files"
	"github.com/suj1e/odela/apps/desktop/internal/panes/terminal"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/settings"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// BrowserPane is the browser controller the shell registers and the control
// dispatcher calls. *browser.Pane implements it.
type BrowserPane interface {
	shell.Pane
	browser.Controller
}

// SessionOpener is the narrow client capability the desktop uses to open a
// session on real core when no ODELA_SESSION_ID is set. The fake client need not
// implement it.
type SessionOpener interface {
	OpenSession(ctx context.Context, harnessID protocol.HarnessId, cwd string) (protocol.SessionSnapshot, error)
}

// SessionAttacher is the narrow client capability that tells a SocketClient
// which session Snapshot and prompts use.
type SessionAttacher interface {
	Attach(sessionID string)
}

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

// App owns the desktop process's state.
type App struct {
	shell    *shell.Shell
	core     client.CoreClient
	prefs    *settings.View
	onboard  *onboarding.Flow
	browser  BrowserPane
	files    shell.Pane
	terminal shell.Pane
	chat     shell.Pane
	note     string
	session  string

	spaces       []shell.Space
	activeSpace  string
	spaceSeq     int
	showAddSpace bool
	addPath      string
	addHarness   int
	addErr       string
	adding       bool

	opts Options

	win          *mygo.Window
	showSettings bool
	server       *control.Server
	realCore     bool
	winFocused   atomic.Bool
	syncCancel   context.CancelFunc
	syncWG       sync.WaitGroup

	uiMu      sync.RWMutex
	uiCtx     *ui.Context
	closeOnce sync.Once
	closeErr  error
}

// New loads settings, chooses a core client and builds the shell with panes.
// It does not create a window or start the control server.
func New(opts Options) (*App, error) {
	app := &App{opts: opts}

	store := opts.SettingsStore
	if store == nil {
		if path, err := settings.DefaultPath(); err == nil {
			store = settings.NewStore(path)
		}
	}
	if opts.SkipSettings {
		app.prefs = settings.New(nil)
	} else {
		app.prefs = settings.New(store)
	}

	if !opts.SkipOnboarding {
		onboardStore := opts.OnboardingStore
		if onboardStore == nil {
			if path, err := onboarding.DefaultPath(); err == nil {
				onboardStore = onboarding.NewStore(path)
			}
		}
		if onboardStore != nil {
			show := true
			if should, err := onboardStore.ShouldShow(); err == nil {
				show = should
			}
			if show {
				app.onboard = onboarding.NewFlow(onboardStore)
			}
		}
	}

	var loadedSpaces []shell.Space
	var loadedActive string
	if opts.SpacesStore != nil {
		if spaces, active, err := opts.SpacesStore.Load(); err == nil {
			loadedSpaces, loadedActive = spaces, active
		} else {
			log.Printf("desktop: load spaces: %v", err)
		}
	}
	explicit := opts.SessionID
	if explicit == "" {
		explicit = os.Getenv("ODELA_SESSION_ID")
	}
	candidate := explicit
	if candidate == "" {
		candidate = spaceSession(loadedSpaces, loadedActive)
	}
	if candidate == "" && opts.SessionState != nil {
		if saved, err := opts.SessionState.Load(); err == nil {
			candidate = saved
		}
	}
	core, note, mode := chooseCore(opts, candidate)
	initialSnapshot := (*protocol.SessionSnapshot)(nil)
	sessionID := candidate
	switch mode {
	case modeFake:
		sessionID = client.FakeSessionID
	case modeUnavailable:
		sessionID = ""
	case modeReal:
		sessionID, initialSnapshot, note = app.recoverSession(core, explicit, candidate, opts.Root)
	}
	app.core = core
	app.note = note
	app.session = sessionID
	app.realCore = mode == modeReal

	s := shell.New(core)
	s.SessionID = sessionID
	s.StatusNote = note
	app.shell = s
	s.SettingsButton = func(c *ui.Context) {
		app.showSettings = true
		c.Invalidate()
	}
	app.spaces = loadedSpaces
	app.activeSpace = loadedActive
	app.initSpaces(sessionID, initialSnapshot, opts.Root)
	s.OnSpaceSelect = app.activateSpace
	s.OnSpaceToggle = func(id string, expanded bool) {
		for i := range app.spaces {
			if app.spaces[i].ID == id {
				app.spaces[i].Expanded = expanded
			}
		}
		app.saveSpaces()
	}
	s.OnSpaceRename = func(id, name string) {
		for i := range app.spaces {
			if app.spaces[i].ID == id {
				app.spaces[i].Name = name
			}
		}
		app.saveSpaces()
	}
	s.OnAddSpace = app.openAddSpace
	s.SetSpaces(app.spaces, app.activeSpace)

	app.chat = chat.New(core, sessionID)
	if handler, ok := app.chat.(interface{ SetAlertHandler(func(chat.Alert)) }); ok {
		handler.SetAlertHandler(app.chatAlert)
	}
	if store, ok := app.chat.(interface{ SetComposerHeight(*float32) }); ok {
		store.SetComposerHeight(s.ComposerHeightStore())
	}
	app.applySnapshot(initialSnapshot, opts.Root)
	if initialSnapshot != nil {
		if seeder, ok := app.chat.(transcriptSeeder); ok {
			seeder.Seed(*initialSnapshot)
		}
	}
	root := opts.Root
	if space, ok := app.currentSpace(); ok && space.Path != "" {
		root = space.Path
	}
	if root == "" && initialSnapshot != nil {
		root = initialSnapshot.Session.Cwd
	}
	if root == "" {
		root, _ = os.Getwd()
	}
	app.browser = opts.Browser
	if app.browser == nil {
		app.browser = browser.New()
	}
	app.files = opts.Files
	if app.files == nil {
		app.files = files.New(files.Config{Root: root})
	}
	app.terminal = opts.Terminal
	if app.terminal == nil {
		app.terminal = terminal.New(terminal.Config{Dir: root})
	}

	for _, pane := range []shell.Pane{app.chat, app.browser, app.files, app.terminal} {
		if pane != nil {
			s.Register(pane)
		}
	}
	s.Focus("chat")
	return app, nil
}

// View renders the first-run flow, or the shell with the settings page modal
// over it.
func (a *App) View(c *ui.Context) {
	a.uiMu.Lock()
	a.uiCtx = c
	a.uiMu.Unlock()
	a.applyPreferences(c)
	if a.onboard != nil && !a.onboard.Done() {
		a.onboard.View(c)
		return
	}
	ui.Column(c).Fill().Children(func() {
		a.shell.View(c)
		a.settingsView(c)
		a.addSpaceView(c)
	})
}

// invalidate asks for the next UI frame from any goroutine.
func (a *App) invalidate() {
	a.uiMu.RLock()
	c := a.uiCtx
	a.uiMu.RUnlock()
	if c != nil {
		c.Invalidate()
	}
}

// settingsView is a page modal over the still-visible shell state.
func (a *App) settingsView(c *ui.Context) {
	open := a.showSettings
	ui.Modal(c, &open, func() {
		t := c.Theme()
		ui.Column(c).Width(640).Height(560).Radius(12).
			Background(t.Background).Border(1, t.Border).Clip().Children(func() {
			a.prefs.SetBack(func() {
				open = false
				c.Invalidate()
			})
			a.prefs.View(c)
		})
	})
	a.showSettings = open
}

// Start creates the window, hands it to panes and starts the control server.
// Call it from mygo.App.WhenReady, as Run does.
func (a *App) Start() (*mygo.Window, error) {
	if a.win != nil {
		return a.win, nil
	}
	win := mygo.NewWindow(mygo.WindowOptions{
		Title:     "odela",
		Width:     1120,
		Height:    720,
		MinWidth:  760,
		MinHeight: 480,
		StateKey:  "main",
		Content:   ui.View(a.View),
	})
	a.win = win
	a.winFocused.Store(true)
	win.OnFocus(func() { a.winFocused.Store(true) })
	win.OnBlur(func() { a.winFocused.Store(false) })
	win.OnClosed(func() {
		a.winFocused.Store(false)
		_ = a.Close()
	})
	mygo.App.OnNotificationClick(func(string) {
		if a.win == nil {
			return
		}
		a.win.Show()
		a.win.Restore()
		a.win.Focus()
	})

	attachErr := a.shell.AttachWindow(win)
	if attachErr != nil {
		log.Printf("desktop: attach panes: %v", attachErr)
	}
	if setter, ok := a.chat.(interface{ SetInvalidate(func()) }); ok {
		setter.SetInvalidate(a.invalidate)
	}
	a.startControl()
	a.startTranscriptSync()
	return win, attachErr
}

func (a *App) startControl() {
	if a.opts.DisableControl {
		return
	}
	paths := a.opts.ControlPaths
	if paths.Socket == "" || paths.Token == "" {
		resolved, err := control.DefaultPaths()
		if err != nil {
			log.Printf("desktop: control paths: %v", err)
			return
		}
		paths = resolved
	}
	server, err := control.NewServer(control.ServerConfig{
		Paths:      paths,
		Dispatcher: a.dispatcher(),
	})
	if err != nil {
		log.Printf("desktop: control server: %v", err)
		return
	}
	if err := server.Start(); err != nil {
		if !errors.Is(err, control.ErrAlreadyRunning) {
			log.Printf("desktop: start control server: %v", err)
		}
		return
	}
	a.server = server
	go func() {
		if err := server.Serve(); err != nil {
			log.Printf("desktop: control server: %v", err)
		}
	}()
}

// Close stops the control server, closes the core connection and every pane.
// It is safe to call more than once.
func (a *App) Close() error {
	a.closeOnce.Do(func() {
		if a.syncCancel != nil {
			a.syncCancel()
			a.syncWG.Wait()
		}
		var errs []error
		if a.server != nil {
			errs = append(errs, a.server.Close())
		}
		if closer, ok := a.core.(interface{ Close() error }); ok {
			errs = append(errs, closer.Close())
		}
		if a.shell != nil {
			errs = append(errs, a.shell.CloseAll())
		}
		a.win = nil
		a.closeErr = errors.Join(errs...)
	})
	return a.closeErr
}

// Run starts MyGo, opens the window and blocks until quit. It always closes the
// server, client and panes on the way out.
func Run() error {
	logFile, err := setupLogging()
	if err != nil {
		log.Printf("desktop: logging: %v", err)
	} else {
		defer logFile.Close()
	}
	app, err := New(Options{
		SessionState: DefaultSessionStore(),
		SpacesStore:  DefaultSpaceStore(),
	})
	if err != nil {
		return err
	}
	mygo.App.WhenReady(func() {
		if _, err := app.Start(); err != nil {
			log.Printf("desktop: start: %v", err)
		}
	})
	runErr := mygo.App.Run()
	closeErr := app.Close()
	if runErr != nil {
		return runErr
	}
	if closeErr != nil {
		return fmt.Errorf("desktop: close: %w", closeErr)
	}
	return nil
}

// Shell returns the shell, for tests and integration wiring.
func (a *App) Shell() *shell.Shell { return a.shell }

// Client returns the chosen core client.
func (a *App) Client() client.CoreClient { return a.core }

// applyPreferences turns the stored appearance settings into the frame's
// theme and zoom. The system theme stays the default and keeps following the
// OS; explicit light/dark choices override it.
func (a *App) applyPreferences(c *ui.Context) {
	prefs := a.prefs.Settings()
	i18n.SetLanguage(prefs.General.Language)
	var base *ui.Theme
	switch prefs.Appearance.Theme {
	case settings.ThemeLight:
		base = ui.LightTheme()
	case settings.ThemeDark:
		base = ui.DarkTheme()
	default:
		base = c.Theme()
	}
	theme := *base
	if accent, ok := accentColor(prefs.Appearance.Accent); ok {
		theme = *theme.WithAccent(accent)
	}
	c.SetTheme(&theme)
	shell.SetPalette(&theme)
	chat.SetPalette(&theme)
	files.SetPalette(&theme)
	if scale := float32(prefs.Appearance.TextScale); scale > 0 && c.Zoom() != scale {
		c.SetZoom(scale)
	}
}

func accentColor(value string) (ui.Color, bool) {
	switch value {
	case settings.AccentBlue:
		return ui.Hex("#3b82f6"), true
	case settings.AccentPurple:
		return ui.Hex("#a855f7"), true
	case settings.AccentGreen:
		return ui.Hex("#22c55e"), true
	case settings.AccentOrange:
		return ui.Hex("#f59e0b"), true
	default:
		return ui.Color{}, false
	}
}

// chatAlert turns chat intent into a desktop notification. It is called from
// the chat consumer goroutine, so it only reads immutable app state and the
// settings snapshot.
func (a *App) chatAlert(alert chat.Alert) {
	prefs := a.prefs.Settings()
	if !alertEnabled(prefs, alert.Kind) || a.winFocused.Load() || !mygo.NotificationsSupported() {
		return
	}
	mygo.NewNotification(alertOptions(alert)).Show()
}

func alertEnabled(prefs settings.Settings, kind chat.AlertKind) bool {
	switch kind {
	case chat.AlertTurnComplete:
		return prefs.Alerts.TurnComplete
	case chat.AlertApprovalNeeded:
		return prefs.Alerts.ApprovalNeeded
	case chat.AlertBackgroundFailure:
		return prefs.Alerts.BackgroundFailure
	}
	return false
}

func alertOptions(alert chat.Alert) mygo.NotificationOptions {
	var title, body, id string
	switch alert.Kind {
	case chat.AlertApprovalNeeded:
		title = i18n.T("需要审批", "Approval needed")
		body = alert.Detail
		id = "odela-approval"
	case chat.AlertBackgroundFailure:
		title = i18n.T("后台失败", "Background failure")
		body = alert.Detail
		id = "odela-background-failure"
	default:
		title = i18n.T("回合完成", "Turn complete")
		body = i18n.T("回合已完成。", "The turn finished.")
		id = "odela-turn-complete"
	}
	if body == "" {
		body = i18n.T("会话需要你的注意。", "The session needs your attention.")
	}
	return mygo.NotificationOptions{ID: id, Group: "odela", Title: title, Body: body}
}

// Settings returns the loaded preferences.
func (a *App) Settings() settings.Settings { return a.prefs.Settings() }

// Note returns the core-selection status line.
func (a *App) Note() string { return a.note }

// ControlServer returns the running control server, or nil.
func (a *App) ControlServer() *control.Server { return a.server }

// Dispatcher returns the control dispatcher wired to this app.
func (a *App) Dispatcher() control.Dispatcher { return a.dispatcher() }
