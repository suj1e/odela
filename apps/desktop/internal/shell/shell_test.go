package shell

import (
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
	s.SetSession(SessionInfo{
		Title:   "真正的会话",
		Harness: "omp",
		State:   SessionWorking,
		Folder:  "odela",
		Branch:  "main",
	})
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

	if !s.Registry.IsVisible("files") {
		t.Fatal("files card is not open by default")
	}
	if s.Registry.IsVisible("browser") || s.Registry.IsVisible("terminal") {
		t.Fatal("browser or terminal opened by default")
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

func TestSidebarHasOneRealSpace(t *testing.T) {
	s, _, _, _ := newTestShell()
	tt := ui.NewTester(s.View, 1200, 800)

	for _, want := range []string{"SPACES", "odela", "真正的会话"} {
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
	if !tt.HasText("真正的会话") {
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
	if tt.HasText("真正的会话") {
		t.Fatalf("session row still drawn in rail: %q", tt.Texts())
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
	if !strings.Contains(strings.Join(tt.Texts(), " "), "真正的会话") {
		t.Fatalf("session row not restored: %q", tt.Texts())
	}
}
