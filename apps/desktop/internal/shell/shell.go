package shell

import (
	"context"
	"fmt"
	"strings"

	"github.com/egoist/mygo/ui"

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

// SessionInfo is what the shell draws for the one real space. Everything here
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

	// SidebarPercent is the share of the window the sidebar takes, and
	// DockPercent the share of the workspace the pane dock takes. Both are
	// driven by ui.SplitPercent so their dividers drag.
	SidebarPercent float32
	DockPercent    float32
	Collapsed      bool
	Tab            string // "spaces" or "agents"

	// Maximized is the dock pane filling the workspace, empty for the split.
	Maximized string
	// Session is the one real space's session. SetSession updates it as core
	// reports snapshots.
	Session SessionInfo

	spaceOpen bool
	defaulted bool
	// expandedPercent remembers the sidebar width across a collapse.
	expandedPercent float32
}

// New builds a shell around c. The client may be a fake in tests and Wave 0.
func New(c client.CoreClient) *Shell {
	s := &Shell{
		Client:         c,
		Registry:       NewRegistry(),
		Bus:            NewBus(),
		SidebarPercent: 20,
		DockPercent:    40,
		Tab:            "spaces",
		Session: SessionInfo{
			Title:   "未连接",
			Harness: "omp",
			State:   SessionIdle,
			Folder:  "odela",
		},
		spaceOpen: true,
	}
	s.registerCommands()
	return s
}

// SetSession updates the current session's display data. It is safe to call
// from the sync goroutine; the fields are plain UI state read on the next
// frame.
func (s *Shell) SetSession(info SessionInfo) {
	if info.Title == "" {
		info.Title = "当前会话"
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

// SetDockPercent sets the dock share and clamps it to 360–640px of the
// current workspace. It exists for tests and app settings.
func (s *Shell) SetDockPercent(c *ui.Context, p float32) {
	s.DockPercent = p
	s.clampDock(c)
}

// Register adds a pane to the shell. It reports false for a duplicate ID.
func (s *Shell) Register(p Pane) bool { return s.Registry.Register(p) }

// Focus moves the focus to pane id.
func (s *Shell) Focus(id string) bool { return s.Registry.Focus(id) }

// SetVisible shows or hides a pane, clearing a maximized card that hides.
func (s *Shell) SetVisible(id string, visible bool) bool {
	if !s.Registry.SetVisible(id, visible) {
		return false
	}
	if !visible && s.Maximized == id {
		s.Maximized = ""
	}
	return true
}

// HidePane hides a pane without unregistering it. Closing from the top bar or
// a card is a hide, so the pane keeps its state and can be opened again. When
// the hidden pane had the focus, chat takes it, as the canvas is always there.
func (s *Shell) HidePane(id string) bool {
	wasFocused := s.Registry.FocusedID() == id
	if !s.SetVisible(id, false) {
		return false
	}
	if wasFocused {
		s.Focus("chat")
	}
	return true
}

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
	} else {
		s.expandedPercent = side
	}
	ui.SplitPercent(c, &side, func() { s.sidebar(c) }, func() { s.workspace(c) }).Fill()
	if !s.Collapsed && side > 0 && side < 90 {
		s.SidebarPercent = side
	}
}

// workspace draws chat beside the dock, or one maximized dock pane.
func (s *Shell) workspace(c *ui.Context) {
	if s.Maximized != "" {
		if _, ok := s.paneByID(s.Maximized); ok && s.Registry.IsVisible(s.Maximized) {
			s.maximized(c)
			return
		}
		s.Maximized = ""
	}
	dock := s.dockPanes()
	if len(dock) == 0 {
		s.chatView(c)
		return
	}
	chat := 100 - s.DockPercent
	ui.SplitPercent(c, &chat, func() { s.chatView(c) }, func() { s.dock(c, dock) }).Fill()
	if chat > 0 && chat < 100 {
		s.DockPercent = 100 - chat
	}
}

// applyDefaults opens the prototype's starting dock: one files card beside the
// chat canvas, with browser and terminal hidden until their top-bar buttons are
// used. It runs once, after the app has registered panes.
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
		case protocol.PaneKindFiles:
			s.Registry.SetVisible(p.ID(), true)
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
			ui.Text(c, "聊天 pane 未注册").TextColor(colTertiary)
		})
		return
	}
	ui.Column(c).Fill().Background(colCanvas).Children(func() {
		s.chatHeader(c)
		ui.Column(c).Grow(1).FillWidth().Children(func() { p.View(c) })
	})
}

func (s *Shell) chatHeader(c *ui.Context) {
	harness := harnessLabel(s.Session.Harness)
	ui.Row(c).FillWidth().Height(44).Padding(0, 14).Gap(8).AlignItems(ui.Center).Children(func() {
		ui.Text(c, fmt.Sprintf("odela · %s", harness)).
			FontSize(12).Bold().TextColor(colText)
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
