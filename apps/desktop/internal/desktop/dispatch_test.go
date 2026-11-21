package desktop

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/control"
	"github.com/suj1e/odela/apps/desktop/internal/panes/browser"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

type fakeCore struct {
	state          client.ConnState
	attached       string
	closed         int
	openErr        error
	openSnapshot   protocol.SessionSnapshot
	snapshot       protocol.SessionSnapshot
	snapshotCalls  int
	snapshotFails  int
	snapshotErr    error
	reconnects     int
	opens          int
	lastHarness    protocol.HarnessId
	lastCwd        string
	snapshots      map[string]protocol.SessionSnapshot
	resumes        int
	resumedFile    string
	resumeSnapshot protocol.SessionSnapshot
	resumeErr      error
}

func (f *fakeCore) Send(context.Context, protocol.Command) error { return nil }
func (f *fakeCore) Events() <-chan protocol.Event                { return make(chan protocol.Event) }
func (f *fakeCore) Snapshot(context.Context) (protocol.EventSessionSnapshot, error) {
	f.snapshotCalls++
	if f.snapshotErr != nil {
		err := f.snapshotErr
		f.snapshotErr = nil
		return protocol.EventSessionSnapshot{}, err
	}
	if f.snapshots != nil && f.attached != "" {
		if snapshot, ok := f.snapshots[f.attached]; ok {
			return protocol.EventSessionSnapshot{Snapshot: snapshot, Seq: snapshot.Seq}, nil
		}
	}
	if f.snapshotFails > 0 {
		f.snapshotFails--
		return protocol.EventSessionSnapshot{}, errors.New("snapshot failed")
	}
	return protocol.EventSessionSnapshot{Snapshot: f.snapshot, Seq: f.snapshot.Seq}, nil
}
func (f *fakeCore) Reconnect(context.Context) error {
	f.reconnects++
	return nil
}
func (f *fakeCore) Status() client.CoreStatus {
	return client.CoreStatus{State: f.state, Endpoint: "test://core"}
}
func (f *fakeCore) OpenSession(_ context.Context, harness protocol.HarnessId, cwd string) (protocol.SessionSnapshot, error) {
	f.opens++
	f.lastHarness = harness
	f.lastCwd = cwd
	if f.openErr != nil {
		return protocol.SessionSnapshot{}, f.openErr
	}
	if f.openSnapshot.Session.Id != "" {
		return f.openSnapshot, nil
	}
	return protocol.SessionSnapshot{Session: protocol.Session{Id: "opened-session"}}, nil
}
func (f *fakeCore) OpenSessionFile(_ context.Context, _ protocol.HarnessId, _, file string) (protocol.SessionSnapshot, error) {
	f.resumes++
	f.resumedFile = file
	if f.resumeErr != nil {
		return protocol.SessionSnapshot{}, f.resumeErr
	}
	return f.resumeSnapshot, nil
}
func (f *fakeCore) Attach(sessionID string) { f.attached = sessionID }
func (f *fakeCore) Close() error            { f.closed++; return nil }

type fakeBrowser struct {
	tabs        []protocol.BrowserTab
	navURL      string
	findText    string
	findForward bool
	zoom        int
	evalValue   any
	content     string
	closed      int
	openURL     string
	screenshots int
}

func (f *fakeBrowser) ID() string                  { return "browser" }
func (f *fakeBrowser) Kind() protocol.PaneKind     { return protocol.PaneKindBrowser }
func (f *fakeBrowser) Title() string               { return "浏览器" }
func (f *fakeBrowser) View(*ui.Context)            {}
func (f *fakeBrowser) Close() error                { f.closed++; return nil }
func (f *fakeBrowser) Tabs() []protocol.BrowserTab { return f.tabs }
func (f *fakeBrowser) NewTab(url string) (protocol.BrowserTab, error) {
	return f.addTab(url), nil
}
func (f *fakeBrowser) Open(url string) (protocol.BrowserTab, error) {
	f.openURL = url
	return f.addTab(url), nil
}
func (f *fakeBrowser) CloseTab(tabID string) error {
	for i, tab := range f.tabs {
		if tab.Id == tabID {
			f.tabs = append(f.tabs[:i], f.tabs[i+1:]...)
			return nil
		}
	}
	return errors.New("no tab")
}
func (f *fakeBrowser) SelectTab(tabID string) (protocol.BrowserTab, error) {
	for i := range f.tabs {
		f.tabs[i].Active = f.tabs[i].Id == tabID
		if f.tabs[i].Id == tabID {
			return f.tabs[i], nil
		}
	}
	return protocol.BrowserTab{}, errors.New("no tab")
}
func (f *fakeBrowser) History(int) ([]protocol.HistoryEntry, error) {
	return []protocol.HistoryEntry{{Url: "https://example.com/", Title: "Example"}}, nil
}
func (f *fakeBrowser) ClearHistory() error { return nil }
func (f *fakeBrowser) Navigate(url string) (protocol.BrowserTab, error) {
	f.navURL = url
	return f.addTab(url), nil
}
func (f *fakeBrowser) Reload(string) (protocol.BrowserTab, error) { return f.current(), nil }
func (f *fakeBrowser) Back(string) (protocol.BrowserTab, error)   { return f.current(), nil }
func (f *fakeBrowser) Forward(string) (protocol.BrowserTab, error) {
	return f.current(), nil
}
func (f *fakeBrowser) Find(text string, forward bool) (browser.FindResult, error) {
	f.findText, f.findForward = text, forward
	return browser.FindResult{Matches: []string{text}, ActiveMatch: 0}, nil
}
func (f *fakeBrowser) Zoom(percent int) (int, error) { f.zoom = percent; return percent, nil }
func (f *fakeBrowser) Click(string) error            { return nil }
func (f *fakeBrowser) Fill(string, string) error     { return nil }
func (f *fakeBrowser) Type(string, string) error     { return nil }
func (f *fakeBrowser) Press(string) error            { return nil }
func (f *fakeBrowser) Snapshot() (protocol.BrowserSnapshot, error) {
	return protocol.BrowserSnapshot{Url: "https://example.com/", Title: "Example"}, nil
}
func (f *fakeBrowser) Screenshot(string) (protocol.Screenshot, error) {
	f.screenshots++
	return protocol.Screenshot{Path: "/tmp/shot.png", Width: 10, Height: 20}, nil
}
func (f *fakeBrowser) Eval(string) (protocol.EvalResult, error) {
	return protocol.EvalResult{Value: f.evalValue}, nil
}
func (f *fakeBrowser) ContentFile(path string) error { f.content = path; return nil }
func (f *fakeBrowser) ContentHTML(html string) error { f.content = html; return nil }
func (f *fakeBrowser) Downloads(int) ([]browser.Download, error) {
	return nil, nil
}
func (f *fakeBrowser) addTab(url string) protocol.BrowserTab {
	tab := protocol.BrowserTab{Id: "tab-1", Url: url, Title: url, Active: true}
	f.tabs = append(f.tabs, tab)
	return tab
}
func (f *fakeBrowser) current() protocol.BrowserTab {
	if len(f.tabs) == 0 {
		return protocol.BrowserTab{}
	}
	return f.tabs[len(f.tabs)-1]
}

type fakeFiles struct {
	revealed string
	opened   string
	root     string
}

func (f *fakeFiles) ID() string              { return "files" }
func (f *fakeFiles) Kind() protocol.PaneKind { return protocol.PaneKindFiles }
func (f *fakeFiles) Title() string           { return "文件" }
func (f *fakeFiles) View(*ui.Context)        {}
func (f *fakeFiles) Reveal(path string) error {
	f.revealed = path
	return nil
}
func (f *fakeFiles) Open(path string) error {
	f.opened = path
	return nil
}
func (f *fakeFiles) SetRoot(path string) error { f.root = path; return nil }

type plainPane struct {
	id    string
	kind  protocol.PaneKind
	title string
}

func (p *plainPane) ID() string              { return p.id }
func (p *plainPane) Kind() protocol.PaneKind { return p.kind }
func (p *plainPane) Title() string           { return p.title }
func (p *plainPane) View(*ui.Context)        {}

type fakeTerminal struct {
	closed int
	dir    string
}

func (f *fakeTerminal) ID() string              { return "terminal" }
func (f *fakeTerminal) Kind() protocol.PaneKind { return protocol.PaneKindTerminal }
func (f *fakeTerminal) Title() string           { return "终端" }
func (f *fakeTerminal) View(*ui.Context)        {}
func (f *fakeTerminal) Close() error            { f.closed++; return nil }
func (f *fakeTerminal) SetDir(dir string)       { f.dir = dir }

func newDispatchApp(t *testing.T, files shell.Pane, sessionID string) (*App, *fakeBrowser, *fakeCore) {
	t.Helper()
	core := &fakeCore{state: client.StateConnected}
	b := &fakeBrowser{}
	app, err := New(Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		Root:           t.TempDir(),
		SessionID:      sessionID,
		Connect: func(context.Context) (client.CoreClient, error) {
			return core, nil
		},
		Browser:        b,
		Files:          files,
		Terminal:       &fakeTerminal{},
		DisableControl: true,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	return app, b, core
}

func TestDispatchStatusAndPanes(t *testing.T) {
	app, browserPane, _ := newDispatchApp(t, &fakeFiles{}, "session-1")
	d := app.Dispatcher()

	result, err := d.Dispatch(context.Background(), protocol.CommandStatus, nil)
	if err != nil {
		t.Fatalf("status: %v", err)
	}
	appData := result["app"].(map[string]any)
	if appData["running"] != true || appData["version"] != control.Version {
		t.Fatalf("app = %+v", appData)
	}
	panes := result["panes"].([]protocol.Pane)
	if len(panes) != 4 {
		t.Fatalf("panes = %d", len(panes))
	}
	sessions := result["sessions"].([]map[string]any)
	if len(sessions) != 1 || sessions[0]["id"] != "session-1" {
		t.Fatalf("sessions = %+v", sessions)
	}

	if _, err := d.Dispatch(context.Background(), protocol.CommandPaneFocus, map[string]any{"name": "browser"}); err != nil {
		t.Fatalf("pane.focus: %v", err)
	}
	if got := app.Shell().Registry.FocusedID(); got != "browser" {
		t.Fatalf("focused = %q", got)
	}
	if _, err := d.Dispatch(context.Background(), protocol.CommandPaneClose, map[string]any{"name": "browser"}); err != nil {
		t.Fatalf("pane.close: %v", err)
	}
	if len(app.Shell().Registry.Infos()) != 4 {
		t.Fatalf("panes after close = %+v", app.Shell().Registry.Infos())
	}
	if app.Shell().Registry.IsVisible("browser") {
		t.Fatal("browser still visible after pane.close")
	}
	if browserPane.closed != 0 {
		t.Fatalf("pane.close closed the browser pane %d times, want hide only", browserPane.closed)
	}
	if got := app.Shell().Registry.FocusedID(); got != "chat" {
		t.Fatalf("focused after close = %q, want chat", got)
	}
	if _, err := d.Dispatch(context.Background(), protocol.CommandPaneOpen, map[string]any{"name": "browser"}); err != nil {
		t.Fatalf("pane.open after close: %v", err)
	}
	if !app.Shell().Registry.IsVisible("browser") || app.Shell().Registry.FocusedID() != "browser" {
		t.Fatalf("browser after reopen visible=%v focused=%q", app.Shell().Registry.IsVisible("browser"), app.Shell().Registry.FocusedID())
	}
}

func TestDispatchBrowser(t *testing.T) {
	app, b, _ := newDispatchApp(t, &fakeFiles{}, "session-1")
	d := app.Dispatcher()

	result, err := d.Dispatch(context.Background(), protocol.CommandBrowserTabsList, nil)
	if err != nil {
		t.Fatalf("tabs.list: %v", err)
	}
	if tabs := result["tabs"].([]protocol.BrowserTab); len(tabs) != 0 {
		t.Fatalf("tabs = %+v", tabs)
	}
	if _, err := d.Dispatch(context.Background(), protocol.CommandBrowserOpen, map[string]any{"url": "https://example.com/"}); err != nil {
		t.Fatalf("browser.open: %v", err)
	}
	if b.openURL != "https://example.com/" {
		t.Fatalf("open URL = %q", b.openURL)
	}
	if _, err := d.Dispatch(context.Background(), protocol.CommandBrowserNavigate, map[string]any{"url": "https://example.com/next"}); err != nil {
		t.Fatalf("navigate: %v", err)
	}
	if b.navURL != "https://example.com/next" {
		t.Fatalf("nav URL = %q", b.navURL)
	}
	find, err := d.Dispatch(context.Background(), protocol.CommandBrowserFind, map[string]any{"text": "needle", "forward": false})
	if err != nil {
		t.Fatalf("find: %v", err)
	}
	if b.findText != "needle" || b.findForward {
		t.Fatalf("find = %+v", b)
	}
	if find["activeMatch"] != 0 {
		t.Fatalf("find result = %+v", find)
	}
	if _, err := d.Dispatch(context.Background(), protocol.CommandBrowserZoom, map[string]any{"percent": float64(125)}); err != nil {
		t.Fatalf("zoom: %v", err)
	}
	if b.zoom != 125 {
		t.Fatalf("zoom = %d", b.zoom)
	}
	if _, err := d.Dispatch(context.Background(), protocol.CommandBrowserSnapshot, nil); err != nil {
		t.Fatalf("snapshot: %v", err)
	}
	if _, err := d.Dispatch(context.Background(), protocol.CommandBrowserScreenshot, nil); err != nil {
		t.Fatalf("screenshot: %v", err)
	}
	if b.screenshots != 1 {
		t.Fatalf("screenshots = %d, want 1", b.screenshots)
	}
	if _, err := d.Dispatch(context.Background(), protocol.CommandBrowserEval, map[string]any{"script": "1+1"}); err != nil {
		t.Fatalf("eval: %v", err)
	}
	if _, err := d.Dispatch(context.Background(), protocol.CommandBrowserContent, map[string]any{"file": "/tmp/page.html"}); err != nil {
		t.Fatalf("content: %v", err)
	}
	if b.content != "/tmp/page.html" {
		t.Fatalf("content = %q", b.content)
	}
	if _, err := d.Dispatch(context.Background(), protocol.CommandBrowserHistoryList, nil); err != nil {
		t.Fatalf("history.list: %v", err)
	}
	if _, err := d.Dispatch(context.Background(), protocol.CommandBrowserHistoryClear, nil); err != nil {
		t.Fatalf("history.clear: %v", err)
	}
}

func TestDispatchFilesCapabilities(t *testing.T) {
	files := &fakeFiles{}
	app, _, _ := newDispatchApp(t, files, "session-1")
	d := app.Dispatcher()
	if _, err := d.Dispatch(context.Background(), protocol.CommandFilesReveal, map[string]any{"path": "/tmp/a"}); err != nil {
		t.Fatalf("files.reveal: %v", err)
	}
	if files.revealed != "/tmp/a" {
		t.Fatalf("revealed = %q", files.revealed)
	}
	if _, err := d.Dispatch(context.Background(), protocol.CommandFilesOpen, map[string]any{"path": "/tmp/b"}); err != nil {
		t.Fatalf("files.open: %v", err)
	}
	if files.opened != "/tmp/b" {
		t.Fatalf("opened = %q", files.opened)
	}

	plainApp, _, _ := newDispatchApp(t, &plainPane{id: "files", kind: protocol.PaneKindFiles, title: "文件"}, "session-1")
	_, err := plainApp.Dispatcher().Dispatch(context.Background(), protocol.CommandFilesReveal, map[string]any{"path": "/tmp/a"})
	if !control.IsCode(err, protocol.ControlErrorUnsupported) {
		t.Fatalf("missing files capability error = %v", err)
	}
}

func TestDispatchInvalidArguments(t *testing.T) {
	app, _, _ := newDispatchApp(t, &fakeFiles{}, "session-1")
	d := app.Dispatcher()
	for _, command := range []protocol.ControlCommandName{
		protocol.CommandPaneFocus,
		protocol.CommandBrowserNavigate,
		protocol.CommandBrowserEval,
		protocol.CommandFilesOpen,
	} {
		if _, err := d.Dispatch(context.Background(), command, nil); !control.IsCode(err, protocol.ControlErrorInvalidArgument) {
			t.Errorf("%s error = %v", command, err)
		}
	}
	if _, err := d.Dispatch(context.Background(), protocol.ControlCommandName("unknown"), nil); !control.IsCode(err, protocol.ControlErrorUnsupported) {
		t.Fatalf("unknown error = %v", err)
	}
}

func TestControlServerServesStatus(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("control: Windows named pipe transport is not implemented")
	}
	dir, err := os.MkdirTemp("/tmp", "odc-")
	if err != nil {
		t.Fatalf("temp dir: %v", err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	paths := control.Paths{
		Socket: filepath.Join(dir, "control.sock"),
		Token:  filepath.Join(dir, "control.token"),
	}
	core := &fakeCore{state: client.StateConnected}
	app, err := New(Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		Root:           t.TempDir(),
		SessionID:      "session-1",
		Connect: func(context.Context) (client.CoreClient, error) {
			return core, nil
		},
		Browser:      &fakeBrowser{},
		Files:        &fakeFiles{},
		Terminal:     &fakeTerminal{},
		ControlPaths: paths,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	app.startControl()
	defer func() {
		if err := app.Close(); err != nil {
			t.Fatalf("Close: %v", err)
		}
	}()
	if app.ControlServer() == nil {
		t.Fatal("control server did not start")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	cli := control.NewClient(control.ClientConfig{Paths: paths})
	result, err := cli.Do(ctx, protocol.CommandStatus, nil)
	if err != nil {
		t.Fatalf("control status: %v", err)
	}
	appData, ok := result["app"].(map[string]any)
	if !ok || appData["running"] != true {
		t.Fatalf("status app = %+v", result["app"])
	}
}

func TestBrowserCommandsRevealHiddenPane(t *testing.T) {
	app, b, _ := newDispatchApp(t, &fakeFiles{}, "session-1")
	d := app.Dispatcher()
	app.Shell().HidePane("browser")
	if app.Shell().Registry.IsVisible("browser") {
		t.Fatal("browser did not hide")
	}

	if _, err := d.Dispatch(context.Background(), protocol.CommandBrowserOpen, map[string]any{"url": "https://example.com/"}); err != nil {
		t.Fatalf("browser.open: %v", err)
	}
	if !app.Shell().Registry.IsVisible("browser") || app.Shell().Registry.FocusedID() != "browser" {
		t.Fatalf("browser open visible=%v focused=%q", app.Shell().Registry.IsVisible("browser"), app.Shell().Registry.FocusedID())
	}

	app.Shell().HidePane("browser")
	if _, err := d.Dispatch(context.Background(), protocol.CommandBrowserScreenshot, nil); err != nil {
		t.Fatalf("screenshot: %v", err)
	}
	if b.screenshots != 1 {
		t.Fatalf("screenshots = %d, want 1", b.screenshots)
	}
	if !app.Shell().Registry.IsVisible("browser") || app.Shell().Registry.FocusedID() != "browser" {
		t.Fatalf("screenshot reveal visible=%v focused=%q", app.Shell().Registry.IsVisible("browser"), app.Shell().Registry.FocusedID())
	}
}

func TestFilesCommandsRevealHiddenPane(t *testing.T) {
	files := &fakeFiles{}
	app, _, _ := newDispatchApp(t, files, "session-1")
	d := app.Dispatcher()
	app.Shell().HidePane("files")

	if _, err := d.Dispatch(context.Background(), protocol.CommandFilesReveal, map[string]any{"path": "main.go"}); err != nil {
		t.Fatalf("files.reveal: %v", err)
	}
	if files.revealed != "main.go" {
		t.Fatalf("revealed = %q", files.revealed)
	}
	if !app.Shell().Registry.IsVisible("files") || app.Shell().Registry.FocusedID() != "files" {
		t.Fatalf("files reveal visible=%v focused=%q", app.Shell().Registry.IsVisible("files"), app.Shell().Registry.FocusedID())
	}
}
