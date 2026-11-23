package shell

import (
	"path/filepath"
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

type testPane struct {
	id     string
	kind   protocol.PaneKind
	title  string
	closed int
}

func (p *testPane) ID() string              { return p.id }
func (p *testPane) Kind() protocol.PaneKind { return p.kind }
func (p *testPane) Title() string           { return p.title }
func (p *testPane) Close() error            { p.closed++; return nil }
func (p *testPane) View(c *ui.Context) {
	ui.Text(c, "view "+p.id).FillWidth()
}

type contentPane struct{ *testPane }

func (p *contentPane) Content(c *ui.Context) {
	ui.Text(c, "content "+p.id).FillWidth()
}

func newTestShell() (*Shell, *testPane, *testPane, *testPane) {
	s := New(nil)
	// Space-specific tests start on the spaces tab; the app default is tested
	// separately.
	s.Tab = "spaces"
	s.SetSession(SessionInfo{
		Title:   "真正的会话",
		Harness: "omp",
		State:   SessionWorking,
		Folder:  "odela",
		Branch:  "main",
	})
	s.SetSpaces([]Space{{
		ID: "s1", Name: "odela", Path: "/tmp/odela", Harness: "omp",
		SessionID: "session-1", State: SessionWorking, Expanded: true,
	}}, "s1")
	chat := &testPane{id: "chat", kind: protocol.PaneKindChat, title: "聊天"}
	files := &testPane{id: "files", kind: protocol.PaneKindFiles, title: "文件"}

	browser := &testPane{id: "browser", kind: protocol.PaneKindBrowser, title: "浏览器"}
	terminal := &testPane{id: "terminal", kind: protocol.PaneKindTerminal, title: "终端"}
	s.Register(chat)
	s.Register(browser)
	s.Register(&contentPane{files})
	s.Register(terminal)
	return s, files, browser, terminal
}

func TestTopBarTogglesOpenFocusAndHide(t *testing.T) {
	s, files, browser, terminal := newTestShell()
	tt := ui.NewTester(s.View, 1200, 800)

	if s.Registry.IsVisible("files") || s.Registry.IsVisible("browser") || s.Registry.IsVisible("terminal") {
		t.Fatal("a dock pane opened by default")
	}

	if err := tt.Click("Terminal"); err != nil {
		t.Fatalf("open terminal: %v", err)
	}
	tt.Frame()
	if !s.Registry.IsVisible("terminal") || s.Registry.FocusedID() != "terminal" {
		t.Fatalf("terminal visible=%v focused=%q", s.Registry.IsVisible("terminal"), s.Registry.FocusedID())
	}
	if !tt.HasText("view terminal") {
		t.Fatalf("terminal not drawn: %q", tt.Texts())
	}

	if err := tt.Click("Terminal"); err != nil {
		t.Fatalf("close terminal: %v", err)
	}
	tt.Frame()
	if s.Registry.IsVisible("terminal") {
		t.Fatal("terminal still visible after its focused toggle")
	}
	if _, ok := s.Registry.Pane("terminal"); !ok {
		t.Fatal("terminal was unregistered by hiding it")
	}
	if terminal.closed != 0 {
		t.Fatalf("terminal closed %d times, want hide only", terminal.closed)
	}

	if err := tt.Click("Browser"); err != nil {
		t.Fatalf("open browser: %v", err)
	}
	tt.Frame()
	if s.Registry.FocusedID() != "browser" {
		t.Fatalf("focused = %q, want browser", s.Registry.FocusedID())
	}
	if !tt.HasText("view browser") {
		t.Fatalf("browser not drawn: %q", tt.Texts())
	}
	// A visible but unfocused pane is focused, not closed.
	if err := tt.Click("Files"); err != nil {
		t.Fatalf("focus files: %v", err)
	}
	tt.Frame()
	if s.Registry.FocusedID() != "files" || !s.Registry.IsVisible("browser") {
		t.Fatalf("focus files: focused=%q browser visible=%v", s.Registry.FocusedID(), s.Registry.IsVisible("browser"))
	}
	if !tt.HasText("content files") {
		t.Fatalf("PaneContent was not used: %q", tt.Texts())
	}
	_ = files
	_ = browser
}

func TestCardCloseMaximizeAndEscape(t *testing.T) {
	s, _, _, _ := newTestShell()
	tt := ui.NewTester(s.View, 1200, 800)
	if err := tt.Click("Files"); err != nil {
		t.Fatalf("open files: %v", err)
	}
	tt.Frame()

	if err := tt.Click("Maximize pane"); err != nil {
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

	if err := tt.Click("Close files pane"); err != nil {
		t.Fatalf("close files: %v", err)
	}
	tt.Frame()
	if s.Registry.IsVisible("files") {
		t.Fatal("files still visible after close")
	}
	if _, ok := s.Registry.Pane("files"); !ok {
		t.Fatal("files unregistered by close")
	}
	if got := s.Registry.FocusedID(); got != "chat" {
		t.Fatalf("focused after close = %q, want chat", got)
	}
	if !s.SetVisible("files", true) || !s.Focus("files") {
		t.Fatal("closed files could not be reopened")
	}
	if tt.HasText("content files") {
		t.Fatalf("closed card still drawn: %q", tt.Texts())
	}
}

func TestSplitStateClampsDock(t *testing.T) {
	s, _, _, _ := newTestShell()
	tt := ui.NewTester(s.View, 1200, 800)
	if s.DockPercent < 39 || s.DockPercent > 41 {
		t.Fatalf("default dock = %v, want 40", s.DockPercent)
	}
	if s.SidebarPercent < 19 || s.SidebarPercent > 21 {
		t.Fatalf("default sidebar = %v, want 20", s.SidebarPercent)
	}

	s.DockPercent = 90
	tt.Frame()
	// 1200 - 240 sidebar = 960 workspace; 640px cap is 66.7%.
	if s.DockPercent > 67 {
		t.Fatalf("dock = %v, want clamped to 640px", s.DockPercent)
	}

	s.DockPercent = 5
	tt.Frame()
	// 360px floor on 960px workspace is 37.5%.
	if s.DockPercent < 37 {
		t.Fatalf("dock = %v, want clamped to 360px", s.DockPercent)
	}
}

func TestDefaultSidebarTabIsAgents(t *testing.T) {
	s := New(nil)
	tt := ui.NewTester(s.View, 1200, 800)
	if !tt.HasText("AGENTS") || tt.HasText("SPACES") {
		t.Fatalf("default tab texts %q", tt.Texts())
	}
}

func TestSidebarHasOneRealSpace(t *testing.T) {
	s, _, _, _ := newTestShell()
	tt := ui.NewTester(s.View, 1200, 800)

	for _, want := range []string{"SPACES", "odela"} {
		if !tt.HasText(want) {
			t.Fatalf("texts %q missing %q", tt.Texts(), want)
		}
	}
	for _, sample := range []string{"buddy-bot", "ukk", "tozdi-relay", "Fix dev server host"} {
		if tt.HasText(sample) {
			t.Fatalf("fabricated sample %q shown", sample)
		}
	}

	if err := tt.Click("agents"); err != nil {
		t.Fatalf("switch to agents: %v", err)
	}
	tt.Frame()
	if !tt.HasText("AGENTS") || !tt.HasText("Working") {
		t.Fatalf("agents tab texts %q", tt.Texts())
	}
	if !tt.HasText("odela") {
		t.Fatalf("agents tab missing current session: %q", tt.Texts())
	}
}

func TestCollapsedSidebarIsRail(t *testing.T) {
	s, _, _, _ := newTestShell()
	tt := ui.NewTester(s.View, 1200, 800)
	if err := tt.Click("Collapse sidebar"); err != nil {
		t.Fatalf("collapse: %v", err)
	}
	tt.Frame()
	if !s.Collapsed {
		t.Fatal("sidebar not collapsed")
	}
	if tt.HasText("SPACES") {
		t.Fatalf("space panel still drawn in rail: %q", tt.Texts())
	}
	if !tt.HasText("Expand sidebar") {
		t.Fatalf("rail missing expand: %q", tt.Texts())
	}
	if err := tt.Click("Expand sidebar"); err != nil {
		t.Fatalf("expand: %v", err)
	}
	tt.Frame()
	if s.Collapsed {
		t.Fatal("sidebar still collapsed")
	}
	if !strings.Contains(strings.Join(tt.Texts(), " "), "SPACES") {
		t.Fatalf("space panel not restored: %q", tt.Texts())
	}
}

func TestComposerHeightStoreIsShellState(t *testing.T) {
	s := New(nil)
	height := s.ComposerHeightStore()
	if *height != 38 {
		t.Fatalf("default height = %v, want 38", *height)
	}
	*height = 180
	if s.ComposerHeight != 180 {
		t.Fatalf("shell height = %v, want 180", s.ComposerHeight)
	}
	if next := s.ComposerHeightStore(); next != height || *next != 180 {
		t.Fatal("store did not keep the shell's height")
	}
}

func TestMultipleSpacesSwitchExpandAndRename(t *testing.T) {
	s := New(nil)
	s.Tab = "spaces"
	s.SetSpaces([]Space{
		{ID: "s1", Name: "odela", Path: "/tmp/odela", Harness: "omp", SessionID: "a", State: SessionWorking, Expanded: true},
		{ID: "s2", Name: "buddy", Path: "/tmp/buddy", Harness: "pi", SessionID: "b", State: SessionDone, Expanded: true},
	}, "s1")
	var selected, toggled, renamed string
	s.OnSpaceSelect = func(id string) { selected = id }
	s.OnSpaceToggle = func(id string, expanded bool) {
		if expanded {
			toggled = id + ":open"
		} else {
			toggled = id + ":closed"
		}
	}
	s.OnSpaceRename = func(id, name string) { renamed = id + ":" + name }
	tt := ui.NewTester(s.View, 1200, 800)

	if !tt.HasText("odela") || !tt.HasText("buddy") {
		t.Fatalf("spaces missing: %q", tt.Texts())
	}
	if err := tt.Click("Session buddy s2"); err != nil {
		t.Fatalf("select buddy: %v", err)
	}
	tt.Frame()
	if selected != "s2" || s.ActiveSpace != "s2" {
		t.Fatalf("selected=%q active=%q", selected, s.ActiveSpace)
	}
	if err := tt.Click("Toggle space buddy"); err != nil {
		t.Fatalf("toggle buddy: %v", err)
	}
	tt.Frame()
	if toggled != "s2:closed" {
		t.Fatalf("toggle callback = %q", toggled)
	}
	if err := tt.Click("Session actions odela"); err != nil {
		t.Fatalf("open session actions: %v", err)
	}
	if err := tt.ChooseMenuItem("重命名"); err != nil {
		t.Fatalf("rename: %v", err)
	}
	tt.Frame()
	s.renameDraft = "renamed-odela"
	if err := tt.Click("保存"); err != nil {
		t.Fatalf("save rename: %v", err)
	}
	tt.Frame()
	if renamed != "s1:renamed-odela" {
		t.Fatalf("renamed callback = %q", renamed)
	}
	if !tt.HasText("renamed-odela") {
		t.Fatalf("renamed space not drawn: %q", tt.Texts())
	}
}

func TestChatHeaderShowsContext(t *testing.T) {
	s, _, _, _ := newTestShell()
	tt := ui.NewTester(s.View, 1200, 800)
	tt.Frame()
	if !tt.HasText("odela · OMP") || !tt.HasText("main") {
		t.Fatalf("header texts %q missing space/harness/branch", tt.Texts())
	}
}

func TestMachineAndScreensPopoversHaveNoFakeRows(t *testing.T) {
	s, _, _, _ := newTestShell()
	tt := ui.NewTester(s.View, 1200, 800)
	tt.Frame()

	if err := tt.Click("Machine local"); err != nil {
		t.Fatalf("open machine popover: %v", err)
	}
	tt.Frame()
	for _, want := range []string{"this machine", machineHost(), "Add Remote Machine…（M2）"} {
		if !tt.HasText(want) {
			t.Fatalf("texts %q missing %q", tt.Texts(), want)
		}
	}
	for _, fake := range []string{"remote-1", "staging-mbp", "studio-mac"} {
		if tt.HasText(fake) {
			t.Fatalf("fake machine %q shown", fake)
		}
	}

	if err := tt.Click("Screens"); err != nil {
		t.Fatalf("open screens popover: %v", err)
	}
	tt.Frame()
	if !tt.HasText("M2") || !tt.HasText("framebuffer") {
		t.Fatalf("screens popover texts %q", tt.Texts())
	}
	if tt.HasText("Add Remote Machine…（M2）") {
		t.Fatalf("machine popover stayed behind screens: %q", tt.Texts())
	}
	for _, fake := range []string{"MacBook Pro", "Remote screen", "screen-1"} {
		if tt.HasText(fake) {
			t.Fatalf("fake screen %q shown", fake)
		}
	}
}

func TestRailSectionRestoresExpandedSidebar(t *testing.T) {
	s, _, _, _ := newTestShell()
	s.SidebarPercent = 31
	tt := ui.NewTester(s.View, 1200, 800)
	if err := tt.Click("Collapse sidebar"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if err := tt.Click("Spaces"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if s.Collapsed {
		t.Fatal("Spaces in the rail did not expand the sidebar")
	}
	if s.SidebarPercent != 31 {
		t.Fatalf("restored width = %v, want 31", s.SidebarPercent)
	}
}

func TestSpacesWithSameFolderShareOneGroup(t *testing.T) {
	s := New(nil)
	s.Tab = "spaces"
	s.SetSpaces([]Space{
		{ID: "s1", Name: "one", Path: "/tmp/testoo", Harness: "omp", SessionID: "a", Expanded: true},
		{ID: "s2", Name: "two", Path: "/tmp/testoo", Harness: "omp", SessionID: "b", Expanded: true},
		{ID: "s3", Name: "three", Path: "/tmp/testoo", Harness: "omp", SessionID: "c", Expanded: true},
		{ID: "s4", Name: "other", Path: "/tmp/other", Harness: "omp", SessionID: "d", Expanded: true},
	}, "s1")
	tt := ui.NewTester(s.View, 1200, 800)
	texts := strings.Join(tt.Texts(), " ")
	if strings.Count(texts, "Space testoo") != 1 {
		t.Fatalf("testoo folder not grouped: %q", texts)
	}
	for _, name := range []string{"one", "two", "three", "other"} {
		if !tt.HasText("Session actions " + name) {
			t.Fatalf("session %q has no actions control: %q", name, texts)
		}
	}
	if err := tt.Click("Toggle space testoo"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if tt.HasText("Session actions one") {
		t.Fatalf("session stayed visible after folding: %q", tt.Texts())
	}
}

func TestFolderNewSessionCallback(t *testing.T) {
	s := New(nil)
	s.Tab = "spaces"
	s.SetSpaces([]Space{
		{ID: "s1", Name: "one", Path: "/tmp/folder", Harness: "omp", SessionID: "a", Expanded: true},
	}, "s1")
	var got string
	s.OnNewSession = func(path string) { got = path }
	tt := ui.NewTester(s.View, 1200, 800)
	if err := tt.Click("Folder actions folder"); err != nil {
		t.Fatalf("open folder actions: %v", err)
	}
	if err := tt.ChooseMenuItem("新建会话"); err != nil {
		t.Fatalf("new session: %v", err)
	}
	if got != filepath.FromSlash("/tmp/folder") {
		t.Fatalf("new session path = %q", got)
	}
}

func TestFolderAndSessionRemoveCallbacks(t *testing.T) {
	s := New(nil)
	s.Tab = "spaces"
	s.SetSpaces([]Space{
		{ID: "s1", Name: "one", Path: "/tmp/folder", Harness: "omp", SessionID: "a", Expanded: true},
		{ID: "s2", Name: "two", Path: "/tmp/folder", Harness: "omp", SessionID: "b", Expanded: true},
	}, "s1")
	var got []string
	s.OnSpacesRemove = func(ids []string, _ string) { got = append(got, ids...) }
	tt := ui.NewTester(s.View, 1200, 800)
	if err := tt.Click("Session actions one"); err != nil {
		t.Fatalf("open session actions: %v", err)
	}
	if err := tt.ChooseMenuItem("移除"); err != nil {
		t.Fatalf("remove session: %v", err)
	}
	if len(got) != 1 || got[0] != "s1" {
		t.Fatalf("session remove ids = %v", got)
	}
	got = nil
	if err := tt.Click("Folder actions folder"); err != nil {
		t.Fatalf("open folder actions: %v", err)
	}
	if err := tt.ChooseMenuItem("移除文件夹"); err != nil {
		t.Fatalf("remove folder: %v", err)
	}
	if len(got) != 2 || got[0] != "s1" || got[1] != "s2" {
		t.Fatalf("folder remove ids = %v", got)
	}
}
