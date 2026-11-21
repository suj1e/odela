package shell

import (
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// topBar is the 40px global bar: machine context, screens placeholder, pane
// toggles and settings.
func (s *Shell) topBar(c *ui.Context) {
	ui.Row(c).FillWidth().Height(40).Padding(0, 10).Gap(3).
		AlignItems(ui.Center).Background(colCanvas).
		BorderWidth(0, 0, 1, 0).BorderColor(colBorder).Children(func() {
		s.machinePill(c)
		iconButton(c, "monitor", "Screens", false, true, 28, nil)
		ui.Spacer(c).Grow(1)
		s.paneToggle(c, "terminal", "terminal", "Terminal")
		s.paneToggle(c, "browser", "browser", "Browser")
		s.paneToggle(c, "files", "folder", "Files")
		ui.Box(c).Width(1).Height(16).Background(colBorder).Margin(4, 4)
		iconButton(c, "settings", "设置", false, false, 28, func() {
			if s.SettingsButton != nil {
				s.SettingsButton(c)
			}
		})
	})
}

func (s *Shell) machinePill(c *ui.Context) {
	b := ui.ButtonBase(c).Height(24).Padding(0, 9).Radius(999).
		Border(1, colBorder).Background(colSubtle).AlignItems(ui.Center).Gap(5).
		Label("Machine local")
	b.Children(func() {
		ui.Text(c, "local").FontSize(11).TextColor(colSecondary)
		ui.Icon(c, Glyph("caret")).Size(10, 10).TextColor(colTertiary)
	})
	b.Disabled(true)
}

// paneToggle opens a hidden pane, focuses a visible one, and hides a focused
// one. Hiding never unregisters the pane.
func (s *Shell) paneToggle(c *ui.Context, id, icon, label string) {
	info, ok := s.paneInfo(id)
	if !ok {
		return
	}
	active := info.Visible
	focused := info.Focused
	iconButton(c, icon, label, active, false, 28, func() {
		switch {
		case !s.Registry.IsVisible(id):
			s.SetVisible(id, true)
			s.Focus(id)
		case s.Registry.FocusedID() == id:
			s.HidePane(id)
		default:
			s.Focus(id)
		}
		c.Invalidate()
	})
	_ = focused
}

func (s *Shell) paneInfo(id string) (protocol.Pane, bool) {
	for _, info := range s.Registry.Infos() {
		if info.Id == id {
			return info, true
		}
	}
	return protocol.Pane{}, false
}

// iconButton is a ghost 28px control. ButtonBase gives it focus and keyboard
// activation without the themed button face.
func iconButton(c *ui.Context, icon, label string, active, disabled bool, size float32, onClick func()) ui.Element {
	b := ui.ButtonBase(c).Size(size, size).Radius(7).
		AlignItems(ui.Center).Justify(ui.Center).Label(label)
	if disabled {
		b.Disabled(true)
	}
	b.Children(func() {
		ui.Icon(c, Glyph(icon)).Size(15, 15).TextColor(buttonText(active, disabled))
	})
	switch {
	case active:
		b.Background(colSelected)
	case b.Hovered() && !disabled:
		b.Background(colHover)
	}
	if b.Clicked() && onClick != nil && !disabled {
		onClick()
	}
	return b
}

func buttonText(active, disabled bool) ui.Color {
	switch {
	case disabled:
		return colTertiary
	case active:
		return colFocus
	default:
		return colSecondary
	}
}
