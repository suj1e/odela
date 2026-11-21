package shell

import (
	"strings"

	"github.com/egoist/mygo/ui"
)

func (s *Shell) sidebarTabs(c *ui.Context) {
	ui.Row(c).FillWidth().Padding(12, 10, 8, 10).Gap(4).
		AlignItems(ui.Center).Children(func() {
		ui.Row(c).Gap(2).Padding(2).Radius(8).
			Border(1, colBorder).Background(colSubtle).Children(func() {
			tabButton(c, "spaces", s.Tab == "spaces", func() {
				if s.Tab == "spaces" {
					return
				}
				s.Tab = "spaces"
				c.Invalidate()
			})
			tabButton(c, "agents", s.Tab == "agents", func() {
				if s.Tab == "agents" {
					return
				}
				s.Tab = "agents"
				c.Invalidate()
			})
		})
		ui.Spacer(c).Grow(1)
		iconButton(c, "panel", "Collapse sidebar", false, false, 26, func() {
			s.expandedPercent = s.SidebarPercent
			s.Collapsed = true
			c.Invalidate()
		})
	})
}

func tabButton(c *ui.Context, label string, active bool, onClick func()) {
	b := ui.ButtonBase(c).Height(24).Padding(0, 10).Radius(6).Label(label)
	b.Children(func() {
		color := colTertiary
		if active {
			color = colText
		}
		ui.Text(c, label).FontSize(11.5).TextColor(color)
	})
	if active {
		b.Background(colSelected)
	} else if b.Hovered() {
		b.Background(colHover)
	}
	if b.Clicked() {
		onClick()
	}
}

func (s *Shell) rail(c *ui.Context) {
	ui.Column(c).FillHeight().FillWidth().PaddingY(10).Gap(4).
		AlignItems(ui.Center).Children(func() {
		iconButton(c, "panel", "Expand sidebar", false, false, 26, func() {
			s.Collapsed = false
			if s.expandedPercent > 0 {
				s.SidebarPercent = s.expandedPercent
			}
			c.Invalidate()
		})
		ui.Box(c).Width(18).Height(1).Background(colBorder).Margin(2, 0)
		iconButton(c, "folder", "Spaces", s.Tab == "spaces", false, 26, func() {
			s.Collapsed = false
			s.Tab = "spaces"
			c.Invalidate()
		})
		iconButton(c, "bot", "Agents", s.Tab == "agents", false, 26, func() {
			s.Collapsed = false
			s.Tab = "agents"
			c.Invalidate()
		})
	})
}

func (s *Shell) spaces(c *ui.Context) {
	ui.Column(c).Grow(1).FillWidth().Children(func() {
		ui.Scroll(c).Grow(1).FillWidth().Children(func() {
			ui.Column(c).FillWidth().Padding(0, 8, 8, 8).Children(func() {
				s.spacesHeader(c)
				s.spaceRow(c)
				if s.spaceOpen {
					s.spaceSession(c)
				}
			})
		})
	})
}

func (s *Shell) spacesHeader(c *ui.Context) {
	ui.Row(c).FillWidth().Padding(8, 8, 4, 8).Gap(6).
		AlignItems(ui.Center).Children(func() {
		ui.Text(c, "SPACES").FontSize(10).FontWeight(650).TextColor(colTertiary)
		ui.Box(c).Padding(0, 4).Radius(999).Background(colSelected).Children(func() {
			ui.Text(c, "1").FontSize(9.5).TextColor(colSecondary)
		})
		ui.Spacer(c).Grow(1)
		iconButton(c, "plus", "Add space", false, true, 24, nil)
	})
}

func (s *Shell) spaceRow(c *ui.Context) {
	// The shell has exactly one real space: this workspace. Its name is the
	// product name, not whatever folder it happens to be checked out in.
	title := "odela"
	b := ui.ButtonBase(c).FillWidth().Height(32).Padding(0, 7).Gap(7).
		Radius(7).AlignItems(ui.Center).Background(colSelected).Label("Space " + title)
	b.Children(func() {
		caret := ui.Icon(c, Glyph("caret")).Size(11, 11).TextColor(colTertiary)
		if s.spaceOpen {
			caret.Rotate(90)
		}
		avatar(c, "O", colWarning, ui.Hex("#3a3326"))
		ui.Text(c, title).FontSize(12).TextColor(colText).Grow(1).SingleLine()
		ui.Text(c, "1").FontSize(9.5).TextColor(colTertiary)
	})
	if b.Clicked() {
		s.spaceOpen = !s.spaceOpen
		c.Invalidate()
	}
}

func avatar(c *ui.Context, letter string, text, background ui.Color) {
	ui.Box(c).Size(22, 22).Radius(6).Background(background).
		AlignItems(ui.Center).Justify(ui.Center).Children(func() {
		ui.Text(c, letter).FontSize(9).Bold().TextColor(text)
	})
}

func (s *Shell) spaceSession(c *ui.Context) {
	ui.Column(c).FillWidth().Margin(1, 0, 4, 21).Padding(0, 0, 0, 6).
		Gap(1).BorderWidth(0, 0, 0, 1).BorderColor(colBorder).Children(func() {
		s.sessionRow(c, true)
	})
}

// sessionRow is one real session: status light, title, agent icon. There is
// never a sample row here; this is core's current session only.
func (s *Shell) sessionRow(c *ui.Context, active bool) {
	title := strings.TrimSpace(s.Session.Title)
	if title == "" {
		title = "当前会话"
	}
	b := ui.ButtonBase(c).FillWidth().Height(28).Padding(0, 7).Gap(7).
		Radius(7).AlignItems(ui.Center).Label("Session " + title)
	if active {
		b.Background(colSelected)
	} else if b.Hovered() {
		b.Background(colHover)
	}
	b.Children(func() {
		statusLight(c, s.Session.State)
		ui.Text(c, title).FontSize(11.5).TextColor(colText).Grow(1).SingleLine()
		agentIcon(c, s.Session.Harness)
		ui.Icon(c, Glyph("pencil")).Size(11, 11).TextColor(colTertiary)
	})
	if b.Clicked() {
		c.Invalidate()
	}
}

func (s *Shell) agents(c *ui.Context) {
	ui.Column(c).Grow(1).FillWidth().Children(func() {
		ui.Scroll(c).Grow(1).FillWidth().Children(func() {
			ui.Column(c).FillWidth().Padding(0, 8, 8, 8).Children(func() {
				ui.Row(c).FillWidth().Padding(8, 8, 4, 8).Gap(6).
					AlignItems(ui.Center).Children(func() {
					ui.Text(c, "AGENTS").FontSize(10).FontWeight(650).TextColor(colTertiary)
					ui.Box(c).Padding(0, 4).Radius(999).Background(colSelected).Children(func() {
						ui.Text(c, "1").FontSize(9.5).TextColor(colSecondary)
					})
				})
				s.agentGroup(c)
			})
		})
	})
}

func (s *Shell) agentGroup(c *ui.Context) {
	state := s.Session.State
	if state == "" {
		state = SessionIdle
	}
	ui.Text(c, stateLabel(state)).FontSize(10).TextColor(colTertiary).Padding(6, 8, 2, 8)
	title := strings.TrimSpace(s.Session.Title)
	if title == "" {
		title = "当前会话"
	}
	b := ui.ButtonBase(c).FillWidth().Height(32).Padding(0, 7).Gap(7).
		Radius(7).AlignItems(ui.Center).Label("Agent " + title)
	b.Children(func() {
		statusLight(c, state)
		ui.Text(c, title).FontSize(11.5).TextColor(colSecondary).Grow(1).SingleLine()
		agentIcon(c, s.Session.Harness)
	})
	if b.Hovered() {
		b.Background(colHover)
	}
	if b.Clicked() {
		c.Invalidate()
	}
}

func statusLight(c *ui.Context, state SessionState) {
	ui.Box(c).Size(7, 7).Radius(999).Background(stateColor(state))
}

func stateColor(state SessionState) ui.Color {
	switch state {
	case SessionWorking:
		return colWarning
	case SessionDone:
		return colSuccess
	case SessionBlocked:
		return colPrime
	default:
		return colTertiary
	}
}

func stateLabel(state SessionState) string {
	switch state {
	case SessionWorking:
		return "Working"
	case SessionDone:
		return "Done"
	case SessionBlocked:
		return "Blocked"
	default:
		return "Idle"
	}
}

func agentIcon(c *ui.Context, harness string) {
	icon, color := "bolt", colWarning
	if strings.EqualFold(harness, "pi") {
		icon, color = "pi", colFocus
	}
	ui.Icon(c, Glyph(icon)).Size(13, 13).TextColor(color)
}
