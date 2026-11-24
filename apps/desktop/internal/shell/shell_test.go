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

func TestPanelTabsOpenSwitchAndClose(t *testing.T) {
	s, files, browser, terminal := newTestShell()
	tt := ui.NewTester(s.View, 1200, 800)

	if s.panels[panelRight].open || s.Registry.IsVisible("files") || s.Registry.IsVisible("browser") || s.Registry.IsVisible("terminal") {
		t.Fatal("right panel or a tab opened by default")
	}

	if err := tt.Click("Panel"); err != nil {
		t.Fatalf("open panel: %v", err)
	}
	tt.Frame()
	if !s.panels[panelRight].open || !tt.HasText("打开一个工具") {
		t.Fatalf("panel empty state missing: %q", tt.Texts())
	}

	if err := tt.Click("添加标签页"); err != nil {
		t.Fatalf("open add menu: %v", err)
	}
	if err := tt.Click("终端"); err != nil {
		t.Fatalf("open terminal tab: %v", err)
	}
	tt.Frame()
	if !s.Registry.IsVisible("terminal") || s.panels[panelRight].active != "terminal" || s.Registry.FocusedID() != "terminal" {
		t.Fatalf("terminal visible=%v active=%q focused=%q", s.Registry.IsVisible("terminal"), s.panels[panelRight].active, s.Registry.FocusedID())
	}
	if !tt.HasText("view terminal") {
		t.Fatalf("terminal not drawn: %q", tt.Texts())
	}

	if err := tt.Click("添加标签页"); err != nil {
		t.Fatalf("open add menu again: %v", err)
	}
	if err := tt.Click("浏览器"); err != nil {
		t.Fatalf("open browser tab: %v", err)
	}
	tt.Frame()
	if !s.Registry.IsVisible("browser") || !s.Registry.IsVisible("terminal") || s.panels[panelRight].active != "browser" {
		t.Fatalf("tabs after browser: active=%q terminal=%v browser=%v", s.panels[panelRight].active, s.Registry.IsVisible("terminal"), s.Registry.IsVisible("browser"))
	}
	if !tt.HasText("view browser") || tt.HasText("view terminal") {
		t.Fatalf("wrong active surface: %q", tt.Texts())
	}

	if err := tt.Click("终端"); err != nil {
		t.Fatalf("switch to terminal tab: %v", err)
	}
	tt.Frame()
	if s.panels[panelRight].active != "terminal" || s.Registry.FocusedID() != "terminal" {
		t.Fatalf("switch active=%q focused=%q", s.panels[panelRight].active, s.Registry.FocusedID())
	}
	if !tt.HasText("view terminal") {
		t.Fatalf("terminal surface missing: %q", tt.Texts())
	}

	if err := tt.Click("面板操作"); err != nil {
		t.Fatalf("open panel actions: %v", err)
	}
	if err := tt.Click("关闭当前标签页"); err != nil {
		t.Fatalf("close terminal tab: %v", err)
	}
	tt.Frame()
	if s.Registry.IsVisible("terminal") {
		t.Fatal("terminal still visible after closing its tab")
	}
	if s.panels[panelRight].active != "browser" || s.Registry.FocusedID() != "browser" {
		t.Fatalf("next tab active=%q focused=%q", s.panels[panelRight].active, s.Registry.FocusedID())
	}
	if _, ok := s.Registry.Pane("terminal"); !ok {
		t.Fatal("terminal was unregistered by closing its tab")
	}
	if terminal.closed != 0 || browser.closed != 0 || files.closed != 0 {
		t.Fatal("closing a tab must not destroy pane resources")
	}
}

func TestPanelMoveTabToBottomAndBack(t *testing.T) {
	s, _, _, _ := newTestShell()
	tt := ui.NewTester(s.View, 1200, 800)
	tt.Frame()
	if !s.OpenPanelTab("terminal") {
		t.Fatal("open terminal tab")
	}
	tt.Frame()
	if err := tt.Click("面板操作"); err != nil {
		t.Fatalf("open actions: %v", err)
	}
	if err := tt.Click("移到下方"); err != nil {
		t.Fatalf("move to bottom: %v", err)
	}
	tt.Frame()
	if !s.panels[panelBottom].open || s.panels[panelBottom].active != "terminal" || s.panels[panelRight].open {
		t.Fatalf("bottom state: open=%v tab=%q rightOpen=%v", s.panels[panelBottom].open, s.panels[panelBottom].active, s.panels[panelRight].open)
	}
	if !tt.HasText("view terminal") {
		t.Fatalf("bottom terminal missing: %q", tt.Texts())
	}
	if err := tt.Click("面板操作"); err != nil {
		t.Fatalf("open bottom actions: %v", err)
	}
	if err := tt.Click("移到右侧"); err != nil {
		t.Fatalf("move back right: %v", err)
	}
	tt.Frame()
	if !s.panels[panelRight].open || s.panels[panelBottom].open || s.panels[panelRight].active != "terminal" {
		t.Fatalf("right state: open=%v bottom=%v active=%q", s.panels[panelRight].open, s.panels[panelBottom].open, s.panels[panelRight].active)
	}
}

func TestSplitStateClampsDock(t *testing.T) {
	s, _, _, _ := newTestShell()
	tt := ui.NewTester(s.View, 1200, 800)
	if s.DockPercent < 54 || s.DockPercent > 56 {
		t.Fatalf("default dock = %v, want 55", s.DockPercent)
	}
	if s.SidebarPercent < 19 || s.SidebarPercent > 21 {
		t.Fatalf("default sidebar = %v, want 20", s.SidebarPercent)
	}

	s.DockPercent = 90
	tt.Frame()
	// 1200 - 240 sidebar = 960 workspace; the panel cap is 70%.
	if s.DockPercent > 70.1 {
		t.Fatalf("dock = %v, want clamped to 70%%", s.DockPercent)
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
	if !tt.HasText("odela") || !tt.HasText("main") {
		t.Fatalf("header texts %q missing space/branch", tt.Texts())
	}
	if tt.HasText("OMP") || tt.HasText("Pi") {
		t.Fatalf("header leaks harness brand: %q", tt.Texts())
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
