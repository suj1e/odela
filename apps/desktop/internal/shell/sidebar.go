package shell

import (
	"fmt"
	"path/filepath"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

func (s *Shell) sidebarTabs(c *ui.Context) {
	selected := 0
	if s.Tab == "spaces" {
		selected = 1
	}
	ui.Row(c).FillWidth().Padding(12, 10, 8, 10).Gap(4).
		AlignItems(ui.Center).Children(func() {
		tabs := ui.TabsBase(c, &selected, 2)
		tabs.List.Gap(2).Padding(2).Radius(8).
			Border(1, colBorder).Background(colSubtle).Children(func() {
			for i, name := range []string{"agents", "spaces"} {
				tab := tabs.Tab(i).Height(24).Padding(0, 10).Radius(6).
					AlignItems(ui.Center)
				if i == selected {
					tab.Background(colSelected)
				} else if tab.Hovered() {
					tab.Background(colHover)
				}
				tab.Children(func() {
					color := colTertiary
					if i == selected {
						color = colText
					}
					ui.Text(c, name).FontSize(11.5).TextColor(color)
				})
			}
		})
		if tabs.List.Changed() {
			if selected == 1 {
				s.Tab = "spaces"
			} else {
				s.Tab = "agents"
			}
			c.Invalidate()
		}
		ui.Spacer(c).Grow(1)
		iconButton(c, "panel", "Collapse sidebar", false, false, 26, func() {
			s.collapseSidebar()
			c.Invalidate()
		})
	})
}

func (s *Shell) rail(c *ui.Context) {
	ui.Column(c).FillHeight().FillWidth().PaddingY(10).Gap(4).
		AlignItems(ui.Center).Children(func() {
		iconButton(c, "panel", "Expand sidebar", false, false, 26, func() {
			s.expandSidebar()
			c.Invalidate()
		})
		ui.Box(c).Width(18).Height(1).Background(colBorder).Margin(2, 0)
		iconButton(c, "bot", "Agents", s.Tab == "agents", false, 26, func() {
			s.expandSidebar()
			s.Tab = "agents"
			c.Invalidate()
		})
		iconButton(c, "folder", "Spaces", s.Tab == "spaces", false, 26, func() {
			s.expandSidebar()
			s.Tab = "spaces"
			c.Invalidate()
		})
	})
}

func (s *Shell) spaces(c *ui.Context) {
	ui.Column(c).Grow(1).FillWidth().Padding(0, 8, 8, 8).Children(func() {
		s.spacesHeader(c)
		rows := s.spaceRows()
		if len(rows) == 0 {
			ui.Text(c, i18n.L("还没有空间")).FontSize(11).TextColor(colTertiary).Padding(10, 8)
			return
		}
		ui.List(c, &s.spacesList, len(rows), func(i int) {
			s.spaceListRow(c, rows[i])
		}).Grow(1).FillWidth()
	})
}

type folderGroup struct {
	Path   string
	Name   string
	Spaces []Space
}

type spaceRow struct {
	folder  folderGroup
	space   Space
	isGroup bool
}

func (s *Shell) spaceRows() []spaceRow {
	groups := s.folderGroups()
	rows := make([]spaceRow, 0, len(groups))
	for _, group := range groups {
		rows = append(rows, spaceRow{folder: group, isGroup: true})
		open := false
		for _, space := range group.Spaces {
			if space.Expanded {
				open = true
				break
			}
		}
		if !open {
			continue
		}
		for _, space := range group.Spaces {
			rows = append(rows, spaceRow{folder: group, space: space})
		}
	}
	return rows
}

func (s *Shell) spaceListRow(c *ui.Context, row spaceRow) {
	if row.isGroup {
		s.folderRow(c, row.folder)
		return
	}
	ui.Row(c).FillWidth().Padding(1, 0, 1, 0).Children(func() {
		ui.Box(c).Width(6)
		ui.Column(c).Grow(1).
			BorderWidth(0, 0, 0, 1).BorderColor(colBorder).Children(func() {
			s.sessionRow(c, row.space)
		})
	})
}

// folderGroups collapses repeated spaces that point at the same folder into
// one folder row. Each Space remains one core session and stays selectable.
func (s *Shell) folderGroups() []folderGroup {
	groups := make([]folderGroup, 0, len(s.Spaces))
	index := make(map[string]int)
	for _, space := range s.Spaces {
		key := ""
		if space.Path != "" {
			key = filepath.Clean(space.Path)
		}
		if key != "" {
			if i, ok := index[key]; ok {
				groups[i].Spaces = append(groups[i].Spaces, space)
				continue
			}
		}
		name := space.Name
		if key != "" {
			base := filepath.Base(key)
			if base == "." || base == string(filepath.Separator) || base == "" {
				name = key
			} else {
				name = base
			}
		}
		if key != "" {
			index[key] = len(groups)
		}
		groups = append(groups, folderGroup{Path: key, Name: name, Spaces: []Space{space}})
	}
	return groups
}

func (s *Shell) spacesHeader(c *ui.Context) {
	ui.Row(c).FillWidth().Padding(8, 8, 4, 8).Gap(6).
		AlignItems(ui.Center).Children(func() {
		ui.Text(c, "SPACES").FontSize(10).FontWeight(650).TextColor(colTertiary)
		ui.Badge(c, fmt.Sprintf("%d", len(s.folderGroups())))
		ui.Spacer(c).Grow(1)
		iconButton(c, "plus", "Add space", false, s.OnAddSpace == nil, 24, func() {
			if s.OnAddSpace != nil {
				s.OnAddSpace(c)
			}
		})
	})
}

func (s *Shell) folderGroup(c *ui.Context, group folderGroup) {
	if len(group.Spaces) == 0 {
		return
	}
	open := false
	for _, space := range group.Spaces {
		if space.Expanded {
			open = true
			break
		}
	}
	row := ui.Row(c).FillWidth().Height(32).Padding(0, 7).Gap(7).
		Radius(7).AlignItems(ui.Center)
	row.Children(func() {
		caret := ui.ButtonBase(c).Size(14, 14).Radius(4).
			AlignItems(ui.Center).Justify(ui.Center).Label("Toggle space " + group.Name)
		caret.Children(func() {
			icon := ui.Icon(c, Glyph("caret")).Size(11, 11).TextColor(colTertiary)
			if open {
				icon.Rotate(90)
			}
		})
		if caret.Hovered() {
			caret.Background(colHover)
		}
		if caret.Clicked() {
			s.setFolderOpen(group, !open)
			c.Invalidate()
			return
		}
		ui.Avatar(c, group.Name, nil)
		name := ui.ButtonBase(c).Grow(1).Height(26).Radius(5).
			AlignItems(ui.Center).Gap(7).Label("Space " + group.Name)
		name.Children(func() {
			ui.Text(c, group.Name).FontSize(12).TextColor(colText).Grow(1).SingleLine()
			ui.Text(c, fmt.Sprintf("%d", len(group.Spaces))).FontSize(9.5).TextColor(colTertiary)
		})
		if name.Clicked() {
			s.setFolderOpen(group, !open)
			c.Invalidate()
		}
		s.folderActions(c, group)
	})
	if open {
		s.folderSessions(c, group)
	}
}

func (s *Shell) setFolderOpen(group folderGroup, open bool) {
	for _, space := range group.Spaces {
		space.Expanded = open
		s.UpdateSpace(space)
		if s.OnSpaceToggle != nil {
			s.OnSpaceToggle(space.ID, open)
		}
	}
}

func (s *Shell) folderSessions(c *ui.Context, group folderGroup) {
	ui.Row(c).FillWidth().Padding(1, 0, 4, 6).Children(func() {
		ui.Box(c).Width(6)
		ui.Column(c).Grow(1).Gap(1).
			BorderWidth(0, 0, 0, 1).BorderColor(colBorder).Children(func() {
			for _, space := range group.Spaces {
				s.sessionRow(c, space)
			}
		})
	})
}

// sessionRow is one real core session under its folder. The status leads,
// the harness mark sits next to the title, and rename stays on the right.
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
		agentIcon(c, space.Harness)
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
		ui.Text(c, title).FontSize(11.5).TextColor(colText).Grow(1).SingleLine()
		s.sessionActions(c, space, title)
	})
	if b.Clicked() {
		s.SetActiveSpace(space.ID)
		if s.OnSpaceSelect != nil {
			s.OnSpaceSelect(space.ID)
		}
		c.Invalidate()
	}
}

func (s *Shell) sessionActions(c *ui.Context, space Space, title string) {
	b := ui.ButtonBase(c).Size(20, 20).Radius(5).
		AlignItems(ui.Center).Justify(ui.Center).Label("Session actions " + title)
	b.Children(func() {
		ui.Icon(c, Glyph("more")).Size(13, 13).TextColor(colTertiary)
	})
	if b.Hovered() {
		b.Background(colHover)
	}
	b.Menu(func(m *ui.Menu) {
		if m.Item(i18n.L("重命名")).Chosen() {
			s.BeginRename(space.ID)
			c.Invalidate()
		}
		if m.Item(i18n.L("移除")).Chosen() && s.OnSpacesRemove != nil {
			s.OnSpacesRemove([]string{space.ID}, title)
			c.Invalidate()
		}
	})
}

func (s *Shell) folderActions(c *ui.Context, group folderGroup) {
	b := ui.ButtonBase(c).Size(20, 20).Radius(5).
		AlignItems(ui.Center).Justify(ui.Center).Label("Folder actions " + group.Name)
	b.Children(func() {
		ui.Icon(c, Glyph("more")).Size(13, 13).TextColor(colTertiary)
	})
	if b.Hovered() {
		b.Background(colHover)
	}
	b.Menu(func(m *ui.Menu) {
		if m.Item(i18n.L("新建会话")).Chosen() && s.OnNewSession != nil {
			s.OnNewSession(group.Path)
			c.Invalidate()
		}
		if m.Item(i18n.L("移除文件夹")).Chosen() && s.OnSpacesRemove != nil {
			ids := make([]string, 0, len(group.Spaces))
			for _, space := range group.Spaces {
				ids = append(ids, space.ID)
			}
			s.OnSpacesRemove(ids, group.Name)
			c.Invalidate()
		}
	})
}

func (s *Shell) agents(c *ui.Context) {
	ui.Column(c).Grow(1).FillWidth().Padding(0, 8, 8, 8).Children(func() {
		ui.Row(c).FillWidth().Padding(8, 8, 4, 8).Gap(6).
			AlignItems(ui.Center).Children(func() {
			ui.Text(c, "AGENTS").FontSize(10).FontWeight(650).TextColor(colTertiary)
			ui.Badge(c, fmt.Sprintf("%d", s.sessionCount()))
		})
		rows := s.agentRows()
		if len(rows) == 0 {
			return
		}
		ui.List(c, &s.agentsList, len(rows), func(i int) {
			s.agentListRow(c, rows[i])
		}).Grow(1).FillWidth()
	})
}

type agentRow struct {
	label string
	space Space
}

func (s *Shell) agentRows() []agentRow {
	rows := make([]agentRow, 0, len(s.Spaces)+4)
	for _, state := range []SessionState{SessionBlocked, SessionWorking, SessionDone, SessionIdle} {
		var spaces []Space
		for _, space := range s.Spaces {
			if space.SessionID == "" || normalizedState(space.State) != state {
				continue
			}
			spaces = append(spaces, space)
		}
		if len(spaces) == 0 {
			continue
		}
		rows = append(rows, agentRow{label: stateLabel(state)})
		for _, space := range spaces {
			rows = append(rows, agentRow{space: space})
		}
	}
	return rows
}

func (s *Shell) agentListRow(c *ui.Context, row agentRow) {
	if row.space.ID == "" {
		ui.Text(c, row.label).FontSize(10).TextColor(colTertiary).Padding(6, 8, 2, 8)
		return
	}
	space := row.space
	b := ui.ButtonBase(c).FillWidth().Height(32).Padding(0, 7).Gap(7).
		Radius(7).AlignItems(ui.Center).Label("Agent " + space.Name + " " + space.ID)
	if space.ID == s.ActiveSpace {
		b.Background(colSelected)
	} else if b.Hovered() {
		b.Background(colHover)
	}
	b.Children(func() {
		statusLight(c, space.State)
		agentIcon(c, space.Harness)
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
		ui.Text(c, space.Name).FontSize(11.5).TextColor(colSecondary).Grow(1).SingleLine()
		s.sessionActions(c, space, space.Name)
	})
	if b.Clicked() {
		s.SetActiveSpace(space.ID)
		if s.OnSpaceSelect != nil {
			s.OnSpaceSelect(space.ID)
		}
		c.Invalidate()
	}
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
