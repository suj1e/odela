package shell

import (
	"fmt"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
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
			s.collapseSidebar()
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
			s.expandSidebar()
			c.Invalidate()
		})
		ui.Box(c).Width(18).Height(1).Background(colBorder).Margin(2, 0)
		iconButton(c, "folder", "Spaces", s.Tab == "spaces", false, 26, func() {
			s.expandSidebar()
			s.Tab = "spaces"
			c.Invalidate()
		})
		iconButton(c, "bot", "Agents", s.Tab == "agents", false, 26, func() {
			s.expandSidebar()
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
				if len(s.Spaces) == 0 {
					ui.Text(c, i18n.L("还没有空间")).FontSize(11).TextColor(colTertiary).Padding(10, 8)
				}
				for _, space := range s.Spaces {
					s.spaceGroup(c, space)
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
			ui.Text(c, fmt.Sprintf("%d", len(s.Spaces))).FontSize(9.5).TextColor(colSecondary)
		})
		ui.Spacer(c).Grow(1)
		iconButton(c, "plus", "Add space", false, s.OnAddSpace == nil, 24, func() {
			if s.OnAddSpace != nil {
				s.OnAddSpace(c)
			}
		})
	})
}

func (s *Shell) spaceGroup(c *ui.Context, space Space) {
	active := space.ID == s.ActiveSpace
	row := ui.Row(c).FillWidth().Height(32).Padding(0, 7).Gap(7).
		Radius(7).AlignItems(ui.Center)
	if active {
		row.Background(colSelected)
	}
	row.Children(func() {
		caret := ui.ButtonBase(c).Size(14, 14).Radius(4).
			AlignItems(ui.Center).Justify(ui.Center).Label("Toggle space " + space.Name)
		caret.Children(func() {
			icon := ui.Icon(c, Glyph("caret")).Size(11, 11).TextColor(colTertiary)
			if space.Expanded {
				icon.Rotate(90)
			}
		})
		if caret.Hovered() {
			caret.Background(colHover)
		}
		if caret.Clicked() {
			space.Expanded = !space.Expanded
			s.UpdateSpace(space)
			if s.OnSpaceToggle != nil {
				s.OnSpaceToggle(space.ID, space.Expanded)
			}
			c.Invalidate()
			return
		}
		avatar(c, spaceAvatar(space), ui.Hex("#f0d9a8"), ui.Hex("#3a3326"))
		if s.renaming == space.ID {
			field := ui.TextInput(c, &s.renameDraft).Grow(1).FontSize(11.5)
			field.OnSubmit(func() {
				s.CommitRename(s.renameDraft)
				c.Invalidate()
			})
			if ui.Button(c, i18n.L("保存")).FontSize(9).Clicked() {
				s.CommitRename(s.renameDraft)
				c.Invalidate()
			}
			return
		}
		name := ui.ButtonBase(c).Grow(1).Height(26).Radius(5).
			AlignItems(ui.Center).Gap(7).Label("Space " + space.Name)
		name.Children(func() {
			ui.Text(c, space.Name).FontSize(12).TextColor(colText).Grow(1).SingleLine()
			if space.SessionID != "" {
				ui.Text(c, "1").FontSize(9.5).TextColor(colTertiary)
			}
		})
		if name.Clicked() {
			s.SetActiveSpace(space.ID)
			if !space.Expanded {
				space.Expanded = true
				s.UpdateSpace(space)
				if s.OnSpaceToggle != nil {
					s.OnSpaceToggle(space.ID, true)
				}
			}
			if s.OnSpaceSelect != nil {
				s.OnSpaceSelect(space.ID)
			}
			c.Invalidate()
		}
		if ui.ButtonBase(c).Size(20, 20).Radius(5).
			AlignItems(ui.Center).Justify(ui.Center).Label("Rename " + space.Name).Clicked() {
			s.BeginRename(space.ID)
			c.Invalidate()
		} else {
			ui.Icon(c, Glyph("pencil")).Size(11, 11).TextColor(colTertiary)
		}
	})
	// The pencil is drawn after the row's children so it sits on its button.
	if space.Expanded && space.SessionID != "" {
		s.spaceSession(c, space)
	}
}

func avatar(c *ui.Context, letter string, text, background ui.Color) {
	ui.Box(c).Size(22, 22).Radius(6).Background(background).
		AlignItems(ui.Center).Justify(ui.Center).Children(func() {
		ui.Text(c, letter).FontSize(10.5).Bold().TextColor(text)
	})
}

func spaceAvatar(space Space) string {
	if space.Name != "" {
		return strings.ToUpper(string([]rune(space.Name)[0]))
	}
	return "O"
}

func (s *Shell) spaceSession(c *ui.Context, space Space) {
	ui.Row(c).FillWidth().Padding(1, 0, 4, 6).Children(func() {
		ui.Box(c).Width(14)
		ui.Column(c).Grow(1).Gap(1).
			BorderWidth(0, 0, 0, 1).BorderColor(colBorder).Children(func() {
			s.sessionRow(c, space)
		})
	})
}

// sessionRow is one real session: status light, title, agent icon. There is
// never a sample row here; this is a core session only.
func (s *Shell) sessionRow(c *ui.Context, space Space) {
	active := space.ID == s.ActiveSpace
	title := strings.TrimSpace(space.Name)
	if title == "" {
		title = i18n.L("当前会话")
	}
	b := ui.ButtonBase(c).FillWidth().Height(28).Padding(0, 7).Gap(7).
		Radius(7).AlignItems(ui.Center).Label("Session " + title + " " + space.ID)
	if active {
		b.Background(colSelected)
	} else if b.Hovered() {
		b.Background(colHover)
	}
	b.Children(func() {
		statusLight(c, space.State)
		ui.Text(c, title).FontSize(11.5).TextColor(colText).Grow(1).SingleLine()
		agentIcon(c, space.Harness)
	})
	if b.Clicked() {
		s.SetActiveSpace(space.ID)
		if s.OnSpaceSelect != nil {
			s.OnSpaceSelect(space.ID)
		}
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
						ui.Text(c, fmt.Sprintf("%d", s.sessionCount())).FontSize(9.5).TextColor(colSecondary)
					})
				})
				for _, state := range []SessionState{SessionBlocked, SessionWorking, SessionDone, SessionIdle} {
					s.agentGroup(c, state)
				}
			})
		})
	})
}

func (s *Shell) sessionCount() int {
	count := 0
	for _, space := range s.Spaces {
		if space.SessionID != "" {
			count++
		}
	}
	return count
}

func (s *Shell) agentGroup(c *ui.Context, state SessionState) {
	var spaces []Space
	for _, space := range s.Spaces {
		if space.SessionID == "" {
			continue
		}
		if normalizedState(space.State) == state {
			spaces = append(spaces, space)
		}
	}
	if len(spaces) == 0 {
		return
	}
	ui.Text(c, stateLabel(state)).FontSize(10).TextColor(colTertiary).Padding(6, 8, 2, 8)
	for _, space := range spaces {
		space := space
		b := ui.ButtonBase(c).FillWidth().Height(32).Padding(0, 7).Gap(7).
			Radius(7).AlignItems(ui.Center).Label("Agent " + space.Name + " " + space.ID)
		if space.ID == s.ActiveSpace {
			b.Background(colSelected)
		} else if b.Hovered() {
			b.Background(colHover)
		}
		b.Children(func() {
			statusLight(c, space.State)
			ui.Text(c, space.Name).FontSize(11.5).TextColor(colSecondary).Grow(1).SingleLine()
			agentIcon(c, space.Harness)
		})
		if b.Clicked() {
			s.SetActiveSpace(space.ID)
			if s.OnSpaceSelect != nil {
				s.OnSpaceSelect(space.ID)
			}
			c.Invalidate()
		}
	}
}

func normalizedState(state SessionState) SessionState {
	switch state {
	case SessionBlocked, SessionWorking, SessionDone, SessionIdle:
		return state
	default:
		return SessionIdle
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
	switch strings.ToLower(strings.TrimSpace(harness)) {
	case "pi":
		piIcon(c)
	case "omp", "":
		ompIcon(c)
	default:
		ui.Icon(c, Glyph("bolt")).Size(13, 13).TextColor(colWarning)
	}
}

// collapseSidebar remembers the expanded share before switching to the rail.
func (s *Shell) collapseSidebar() {
	if s.Collapsed {
		return
	}
	s.expandedPercent = s.SidebarPercent
	s.Collapsed = true
}

// expandSidebar restores the share saved by collapseSidebar, whether the
// reader uses the rail arrow or one of the rail's section buttons.
func (s *Shell) expandSidebar() {
	s.Collapsed = false
	if s.expandedPercent > 0 {
		s.SidebarPercent = s.expandedPercent
	}
	// The first rebuild still contains the rail's intrinsic width; don't
	// let that transient split value overwrite the remembered share.
	s.skipSidebarSync = true
}
