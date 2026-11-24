package shell

import (
	"context"
	"fmt"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// SessionState is the shell's display grouping for the current session, the
// same four groups the sidebar's agents tab uses.
type SessionState string

const (
	SessionBlocked SessionState = "blocked"
	SessionWorking SessionState = "working"
	SessionDone    SessionState = "done"
	SessionIdle    SessionState = "idle"
)

// Space is one workspace: a folder, a harness and its core session. The shell
// draws it; the desktop owns persistence and switching.
type Space struct {
	ID           string       `json:"id"`
	Name         string       `json:"name"`
	Path         string       `json:"path"`
	Harness      string       `json:"harness"`
	SessionID    string       `json:"sessionId"`
	State        SessionState `json:"state"`
	ApprovalMode string       `json:"approvalMode,omitempty"`
	Expanded     bool         `json:"expanded"`
}

// SessionInfo is what the shell draws for the active space. Everything here
// comes from core or the workspace; the shell never invents a session.
type SessionInfo struct {
	Title    string
	Harness  string
	State    SessionState
	Folder   string
	Branch   string
	Model    string
	Thinking string
}

// Shell is the desktop window's frame. It owns the panes, their focus and
// visibility, the three-column layout and the command bus; panes know nothing
// of each other.
type Shell struct {
	Client    client.CoreClient
	Registry  *Registry
	Bus       *Bus
	SessionID string
	// StatusNote is an optional application line shown in the status view,
	// such as whether core is connected or the fake client is in use.
	StatusNote string
	// SettingsButton, when set, opens the app's settings modal.
	SettingsButton func(c *ui.Context)
	// Popout moves a tab into its own native window. It returns false when the
	// pane cannot leave the main window.
	Popout func(id string) bool

	// SidebarPercent is the share of the window the sidebar takes, and
	// DockPercent the share of the workspace the pane dock takes. Both are
	// driven by ui.SplitPercent so their dividers drag.
	SidebarPercent float32
	DockPercent    float32
	Collapsed      bool
	Tab            string // "spaces" or "agents"

	// ComposerHeight is the chat composer input height, shared so panes and
	// reopen keep it. Zero means the default 54.
	ComposerHeight float32
	// panels hold the state of the four dock sides. A pane becomes a tab on
	// the side in panelOf; active is the selected tab on that side.
	panels  [4]panelState
	panelOf map[string]panelSide
	// Maximized is the panel filling the workspace, empty for the split.
	Maximized string
	// Session is the active space's session. SetSession updates it as core
	// reports snapshots.
	Session SessionInfo
	// Spaces are the real workspaces shown in the sidebar, and ActiveSpace is
	// the selected one. SetSpaces replaces both.
	Spaces         []Space
	ActiveSpace    string
	OnSpaceSelect  func(id string)
	OnSpaceToggle  func(id string, expanded bool)
	OnSpaceRename  func(id, name string)
	OnSpacesRemove func(ids []string, label string)
	OnAddSpace     func(c *ui.Context)
	OnNewSession   func(path string)

	spacesList ui.ListState
	agentsList ui.ListState
	machineOpen   bool
	screensOpen   bool
	panelAddOpen  bool
	panelMoreOpen bool
	renaming      string
	renameDraft   string
	defaulted     bool
	// expandedPercent remembers the sidebar width across a collapse.
	expandedPercent float32
	skipSidebarSync bool
}

// New builds a shell around c. The client may be a fake in tests and Wave 0.
func New(c client.CoreClient) *Shell {
	s := &Shell{
		Client:         c,
		Registry:       NewRegistry(),
		Bus:            NewBus(),
		SidebarPercent: 20,
		DockPercent:    55,
		panelOf:        make(map[string]panelSide),
		Tab:            "agents",
		Session: SessionInfo{
			Title:   i18n.L("未连接"),
			Harness: "omp",
			State:   SessionIdle,
			Folder:  "odela",
		},
	}
	for side := panelRight; side <= panelBottom; side++ {
		s.panels[side].percent = defaultPanelPercent(side)
	}
	s.registerCommands()
	return s
}

// SetSpaces replaces the sidebar's spaces and the active selection. The
// desktop keeps the authoritative slice and persists it after callbacks.
func (s *Shell) SetSpaces(spaces []Space, active string) {
	s.Spaces = append([]Space(nil), spaces...)
	if active == "" && len(s.Spaces) > 0 {
		active = s.Spaces[0].ID
	}
	s.ActiveSpace = active
}

// Active returns the selected space.
func (s *Shell) Active() (Space, bool) {
	for _, space := range s.Spaces {
		if space.ID == s.ActiveSpace {
			return space, true
		}
	}
	return Space{}, false
}

// Space returns one space by id.
func (s *Shell) Space(id string) (Space, bool) {
	for _, space := range s.Spaces {
		if space.ID == id {
			return space, true
		}
	}
	return Space{}, false
}

// SetActiveSpace changes only the selection; the desktop attaches and seeds.
func (s *Shell) SetActiveSpace(id string) {
	for _, space := range s.Spaces {
		if space.ID == id {
			s.ActiveSpace = id
			return
		}
	}
}

// UpdateSpace replaces one space in place, keeping order and selection.
func (s *Shell) UpdateSpace(space Space) {
	for i := range s.Spaces {
		if s.Spaces[i].ID == space.ID {
			s.Spaces[i] = space
			return
		}
	}
	s.Spaces = append(s.Spaces, space)
}

// BeginRename turns a space's title into an inline field.
func (s *Shell) BeginRename(id string) {
	space, ok := s.Space(id)
	if !ok {
		return
	}
	s.renaming = id
	s.renameDraft = space.Name
}

// CommitRename saves the inline title, locally and through the callback.
func (s *Shell) CommitRename(name string) {
	if s.renaming == "" {
		return
	}
	name = strings.TrimSpace(name)
	if name == "" {
		s.renaming = ""
		return
	}
	id := s.renaming
	for i := range s.Spaces {
		if s.Spaces[i].ID == id {
			s.Spaces[i].Name = name
			break
		}
	}
	s.renaming = ""
	if s.OnSpaceRename != nil {
		s.OnSpaceRename(id, name)
	}
}

// CancelRename leaves the inline field without saving.
func (s *Shell) CancelRename() { s.renaming = "" }

// ComposerHeightStore returns the shell-owned composer height, initializing
// it on first use. The chat pane keeps a pointer to it so dragging persists
// beyond a rebuild and a hidden chat pane loses nothing.
func (s *Shell) ComposerHeightStore() *float32 {
	if s.ComposerHeight <= 0 {
		s.ComposerHeight = 38
	}
	return &s.ComposerHeight
}

// SetSession updates the current session's display data. It is safe to call
// from the sync goroutine; the fields are plain UI state read on the next
// frame.
func (s *Shell) SetSession(info SessionInfo) {
	if info.Title == "" {
		info.Title = i18n.L("当前会话")
	}
	if info.Harness == "" {
		info.Harness = "omp"
	}
	if info.State == "" {
		info.State = SessionIdle
	}
	if info.Folder == "" {
		info.Folder = "odela"
	}
	s.Session = info
}

// SetDockPercent sets the right panel's share and clamps it to 360 DIPs and
// 70% of the current workspace. It exists for tests and app settings.
func (s *Shell) SetDockPercent(c *ui.Context, p float32) {
	s.DockPercent = p
	s.clampDock(c)
}

// Register adds a pane to the shell. It reports false for a duplicate ID.
func (s *Shell) Register(p Pane) bool { return s.Registry.Register(p) }

// CloseAll closes every pane and releases its resources.
func (s *Shell) CloseAll() error { return s.Registry.CloseAll() }

// View builds the window: global top bar, sidebar and the workspace with the
// chat canvas and the dock cards.
func (s *Shell) View(c *ui.Context) {
	s.applyDefaults()
	s.clampDock(c)
	c.OnWindowShortcut(0, ui.KeyEscape, func() {
		if s.Maximized != "" {
			s.Maximized = ""
			c.Invalidate()
		}
	})

	ui.Column(c).Fill().Background(colCanvas).Children(func() {
		s.topBar(c)
		ui.Row(c).Grow(1).FillWidth().Children(func() {
			s.body(c)
		})
	})
}

// body draws the sidebar split from the workspace. A collapsed sidebar is a
// 58px rail and still uses the split seam so the divider does not jump.
func (s *Shell) body(c *ui.Context) {
	width, _ := c.Size()
	side := s.SidebarPercent
	if side <= 0 {
		side = 20
	}
	if s.Collapsed {
		side = 58 / maxf(width, 1) * 100
	} else if !s.skipSidebarSync {
		s.expandedPercent = side
	}
	ui.SplitPercent(c, &side, func() { s.sidebar(c) }, func() { s.workspace(c) }).Fill()
	if !s.Collapsed && side > 0 && side < 90 && !s.skipSidebarSync {
		s.SidebarPercent = side
	}
	s.skipSidebarSync = false
}

// workspace composes the four dock sides around the chat canvas. Top and
// bottom span the workspace; left and right flank the middle row.
func (s *Shell) workspace(c *ui.Context) {
	if s.Maximized != "" {
		if _, ok := s.paneByID(s.Maximized); ok && s.Registry.IsVisible(s.Maximized) {
			s.maximized(c)
			return
		}
		s.Maximized = ""
	}
	s.drawWorkspace(c)
}

func (s *Shell) sideShown(side panelSide) bool {
	if !s.panels[side].open {
		return false
	}
	if len(s.panelTabsOn(side)) > 0 {
		return true
	}
	return side == panelRight
}

func (s *Shell) drawWorkspace(c *ui.Context) {
	if s.sideShown(panelTop) {
		top := clampPercent(s.panels[panelTop].percent, 18, 55)
		ui.SplitVerticalPercent(c, &top, func() {
			s.panel(c, s.panelTabsOn(panelTop), false, panelTop)
		}, func() {
			s.drawMiddleAndBottom(c)
		}).Fill()
		s.panels[panelTop].percent = top
		return
	}
	s.drawMiddleAndBottom(c)
}

func (s *Shell) drawMiddleAndBottom(c *ui.Context) {
	if s.sideShown(panelBottom) {
		drawer := clampPercent(s.panels[panelBottom].percent, 18, 55)
		top := 100 - drawer
		ui.SplitVerticalPercent(c, &top, func() {
			s.drawMiddle(c)
		}, func() {
			s.panel(c, s.panelTabsOn(panelBottom), false, panelBottom)
		}).Fill()
		s.panels[panelBottom].percent = 100 - top
		return
	}
	s.drawMiddle(c)
}

func (s *Shell) drawMiddle(c *ui.Context) {
	if s.sideShown(panelLeft) {
		left := clampPercent(s.panels[panelLeft].percent, 22, 50)
		ui.SplitPercent(c, &left, func() {
			s.panel(c, s.panelTabsOn(panelLeft), false, panelLeft)
		}, func() {
			s.drawChatAndRight(c)
		}).Fill()
		s.panels[panelLeft].percent = left
		return
	}
	s.drawChatAndRight(c)
}

func (s *Shell) drawChatAndRight(c *ui.Context) {
	if !s.sideShown(panelRight) {
		s.chatView(c)
		return
	}
	chat := 100 - clampPercent(s.DockPercent, 30, 70)
	ui.SplitPercent(c, &chat, func() {
		s.chatView(c)
	}, func() {
		s.panel(c, s.panelTabsOn(panelRight), false, panelRight)
	}).Fill()
	s.DockPercent = 100 - chat
}

func clampPercent(value, low, high float32) float32 {
	if value < low {
		return low
	}
	if value > high {
		return high
	}
	return value
}

// applyDefaults starts with only the chat canvas. Dock panes stay hidden until
// their top-bar buttons are used; it runs once, after panes are registered.
func (s *Shell) applyDefaults() {
	if s.defaulted || len(s.Registry.Panes()) == 0 {
		return
	}
	s.defaulted = true
	for _, p := range s.Registry.Panes() {
		switch p.Kind() {
		case protocol.PaneKindChat:
			s.Registry.SetVisible(p.ID(), true)
			s.Registry.Focus(p.ID())
		default:
			s.Registry.SetVisible(p.ID(), false)
		}
	}
}

func (s *Shell) sidebar(c *ui.Context) {
	ui.Column(c).Fill().Background(colSidebar).Children(func() {
		if s.Collapsed {
			s.rail(c)
			return
		}
		s.sidebarTabs(c)
		if s.Tab == "agents" {
			s.agents(c)
		} else {
			s.spaces(c)
		}
	})
}

func (s *Shell) chatView(c *ui.Context) {
	p, ok := s.paneByID("chat")
	if !ok {
		ui.Column(c).Fill().Background(colCanvas).Center().Children(func() {
			ui.Text(c, i18n.L("聊天 pane 未注册")).TextColor(colTertiary)
		})
		return
	}
	ui.Column(c).Fill().Background(colCanvas).Children(func() {
		s.chatHeader(c)
		ui.Column(c).Grow(1).FillWidth().Children(func() { p.View(c) })
	})
}

func (s *Shell) paneByID(id string) (Pane, bool) { return s.Registry.Pane(id) }

func harnessLabel(h string) string {
	if strings.EqualFold(h, "pi") {
		return "Pi"
	}
	return "OMP"
}

// registerCommands wires the same operations the control dispatcher and top
// bar use.
func (s *Shell) registerCommands() {
	s.Bus.Handle("pane.focus", func(_ context.Context, args map[string]any) error {
		id, _ := args["pane"].(string)
		if id == "" {
			return fmt.Errorf("pane.focus: pane is required")
		}
		if _, ok := s.paneByID(id); !ok {
			return fmt.Errorf("pane.focus: no pane %q", id)
		}
		s.SetVisible(id, true)
		if !s.Focus(id) {
			return fmt.Errorf("pane.focus: cannot focus pane %q", id)
		}
		return nil
	})
	s.Bus.Handle("pane.open", func(_ context.Context, args map[string]any) error {
		id, _ := args["pane"].(string)
		if id == "" {
			return fmt.Errorf("pane.open: pane is required")
		}
		if !s.SetVisible(id, true) {
			return fmt.Errorf("pane.open: no pane %q", id)
		}
		if !s.Focus(id) {
			return fmt.Errorf("pane.open: cannot focus pane %q", id)
		}
		return nil
	})
	s.Bus.Handle("pane.close", func(_ context.Context, args map[string]any) error {
		id, _ := args["pane"].(string)
		if id == "" {
			return fmt.Errorf("pane.close: pane is required")
		}
		if !s.HidePane(id) {
			return fmt.Errorf("pane.close: no pane %q", id)
		}
		return nil
	})
	s.Bus.Handle("pane.list", func(_ context.Context, _ map[string]any) error { return nil })
}
