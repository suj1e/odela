package shell

import (
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

const panelHeaderHeight = 38

// panelTabs returns every visible dock pane in registry order. Chat is the
// canvas, never a tab.
func (s *Shell) panelTabs() []protocol.Pane {
	infos := s.Registry.Infos()
	tabs := make([]protocol.Pane, 0, len(infos))
	for _, info := range infos {
		if info.Kind == protocol.PaneKindChat || !info.Visible {
			continue
		}
		tabs = append(tabs, info)
	}
	return tabs
}

// panelTabsOn returns the tabs docked on one side.
func (s *Shell) panelTabsOn(side panelSide) []protocol.Pane {
	all := s.panelTabs()
	tabs := make([]protocol.Pane, 0, len(all))
	for _, tab := range all {
		if s.sideOf(tab.Id) == side {
			tabs = append(tabs, tab)
		}
	}
	return tabs
}

func (s *Shell) firstPanelTabOn(side panelSide) string {
	tabs := s.panelTabsOn(side)
	if len(tabs) == 0 {
		return ""
	}
	return tabs[0].Id
}

func (s *Shell) firstPanelTab() string {
	return s.firstPanelTabOn(panelRight)
}

// panelCandidates lists panes that can be added as a tab.
func (s *Shell) panelCandidates() []protocol.Pane {
	infos := s.Registry.Infos()
	out := make([]protocol.Pane, 0, len(infos))
	for _, info := range infos {
		if info.Kind == protocol.PaneKindChat || info.Visible {
			continue
		}
		out = append(out, info)
	}
	return out
}

func (s *Shell) paneKind(id string) protocol.PaneKind {
	if p, ok := s.paneByID(id); ok {
		return p.Kind()
	}
	return ""
}

func (s *Shell) panelTitle(info protocol.Pane) string {
	if p, ok := s.paneByID(info.Id); ok {
		if titled, ok := p.(TabTitle); ok {
			if title := titled.TabTitle(); title != "" {
				return title
			}
		}
	}
	return info.Title
}

func (s *Shell) activePanelTab(tabs []protocol.Pane, side panelSide) string {
	state := &s.panels[side]
	for _, tab := range tabs {
		if tab.Id == state.active {
			return tab.Id
		}
	}
	if len(tabs) == 0 {
		state.active = ""
		return ""
	}
	state.active = tabs[0].Id
	return state.active
}

func (s *Shell) panel(c *ui.Context, tabs []protocol.Pane, maximized bool, side panelSide) {
	active := s.activePanelTab(tabs, side)
	ui.Column(c).Fill().Background(colFrame).Children(func() {
		s.panelHeader(c, tabs, active, maximized, side)
		if active == "" {
			s.panelEmpty(c, side)
			return
		}
		pane, ok := s.paneByID(active)
		if !ok {
			s.panelEmpty(c, side)
			return
		}
		ui.Column(c).Grow(1).FillWidth().Children(func() {
			if content, ok := pane.(PaneContent); ok {
				content.Content(c)
				return
			}
			pane.View(c)
		})
	})
}

func (s *Shell) panelHeader(c *ui.Context, tabs []protocol.Pane, active string, maximized bool, side panelSide) {
	header := ui.Row(c).FillWidth().Height(panelHeaderHeight).Padding(0, 7).Gap(3).
		AlignItems(ui.Center).Background(colSidebar).
		BorderWidth(0, 0, 1, 0).BorderColor(colBorder)

	header.Children(func() {
		if len(tabs) > 0 {
			selected := 0
			for i, tab := range tabs {
				if tab.Id == active {
					selected = i
					break
				}
			}
			list := ui.TabsBase(c, &selected, len(tabs))
			list.List.Shrink(0).Height(30).Gap(3).ClipX().Children(func() {
				for i, tab := range tabs {
					s.panelTab(c, list.Tab(i), tab, tab.Id == active)
				}
			})
			if list.List.Changed() && selected >= 0 && selected < len(tabs) {
				s.panels[side].active = tabs[selected].Id
				s.Focus(tabs[selected].Id)
				c.Invalidate()
			}
		}

		s.panelAdd(c, side)
		ui.Spacer(c).Grow(1)
		if maximized {
			iconButton(c, "collapse", i18n.L("还原"), true, false, 24, func() {
				s.Maximized = ""
				c.Invalidate()
			})
		} else {
			iconButton(c, "expand", i18n.L("最大化"), false, active == "", 24, func() {
				if active != "" {
					s.Maximized = active
					c.Invalidate()
				}
			})
		}
		s.panelMore(c, active, maximized, side)
	})
}

func (s *Shell) panelTab(c *ui.Context, tab ui.Element, info protocol.Pane, active bool) {
	tab.Height(26).MaxWidth(190).Padding(0, 7).Radius(7).Gap(4).
		AlignItems(ui.Center).Label(s.panelTitle(info))
	if active {
		tab.Background(colSelected)
	} else if tab.Hovered() {
		tab.Background(colHover)
	}
	tab.Children(func() {
		ui.Icon(c, Glyph(panelGlyph(info.Kind))).Size(12, 12).
			TextColor(panelTabColor(active))
		ui.Text(c, s.panelTitle(info)).FontSize(11).TextColor(panelTabColor(active)).
			MaxWidth(150).SingleLine().Ellipsis("…")
	})
}

func panelGlyph(kind protocol.PaneKind) string {
	switch kind {
	case protocol.PaneKindBrowser:
		return "browser"
	case protocol.PaneKindFiles:
		return "folder"
	case protocol.PaneKindTerminal:
		return "terminal"
	case protocol.PaneKindSubagents:
		return "bot"
	default:
		return "panel-right"
	}
}

func panelTabColor(active bool) ui.Color {
	if active {
		return colText
	}
	return colTertiary
}

func (s *Shell) panelAdd(c *ui.Context, side panelSide) {
	add := iconButton(c, "plus", i18n.L("添加标签页"), false, len(s.panelCandidates()) == 0, 24, func() {
		s.panelAddOpen = !s.panelAddOpen
		s.panelMoreOpen = false
		c.Invalidate()
	})
	ui.PopoverBase(c, add, &s.panelAddOpen, func(panel ui.Element) {
		panel.Width(218).AttachTo(add, ui.AnchorTopEnd, ui.AnchorBottomEnd).
			Margin(0, 0, 6, 0).Padding(6).Gap(2).Radius(10).
			Background(colRaised).Border(1, colBorderStrong)
		panel.Children(func() {
			ui.Text(c, i18n.L("打开标签页")).FontSize(10).TextColor(colTertiary).
				Padding(4, 7, 5, 7)
			candidates := s.panelCandidates()
			if len(candidates) == 0 {
				ui.Text(c, i18n.L("所有工具都已打开")).FontSize(11).TextColor(colTertiary).
					Padding(6, 7)
				return
			}
			for _, info := range candidates {
				item := ui.ButtonBase(c).FillWidth().Height(30).Padding(0, 7).Radius(6).
					AlignItems(ui.Center).Gap(7).Label(s.panelTitle(info))
				item.Children(func() {
					ui.Icon(c, Glyph(panelGlyph(info.Kind))).Size(12, 12).TextColor(colTertiary)
					ui.Text(c, s.panelTitle(info)).FontSize(11.5).TextColor(colSecondary).FillWidth()
				})
				if item.Clicked() {
					s.panelAddOpen = false
					s.OpenPanelTabAt(info.Id, side)
					c.Invalidate()
				}
			}
		})
	})
}

func (s *Shell) panelMore(c *ui.Context, active string, maximized bool, side panelSide) {
	more := iconButton(c, "more", i18n.L("面板操作"), false, false, 24, func() {
		s.panelMoreOpen = !s.panelMoreOpen
		s.panelAddOpen = false
		c.Invalidate()
	})
	ui.PopoverBase(c, more, &s.panelMoreOpen, func(panel ui.Element) {
		panel.Width(206).AttachTo(more, ui.AnchorTopEnd, ui.AnchorBottomEnd).
			Margin(0, 0, 6, 0).Padding(6).Gap(2).Radius(10).
			Background(colRaised).Border(1, colBorderStrong)
		panel.Children(func() {
			if maximized {
				if s.panelAction(c, "还原面板", "collapse") {
					s.panelMoreOpen = false
					s.Maximized = ""
					c.Invalidate()
				}
			} else if active != "" && s.panelAction(c, "最大化面板", "expand") {
				s.panelMoreOpen = false
				s.Maximized = active
				c.Invalidate()
			}
			if active != "" && s.Popout != nil && s.paneKind(active) != protocol.PaneKindBrowser &&
				s.panelAction(c, i18n.L("在新窗口打开"), "expand") {
				s.panelMoreOpen = false
				if s.Popout(active) {
					c.Invalidate()
				}
			}
			if active != "" {
				for _, target := range []panelSide{panelLeft, panelRight, panelTop, panelBottom} {
					if target == side {
						continue
					}
					if s.panelAction(c, panelMoveLabel(target), "panel-right") {
						s.panelMoreOpen = false
						s.MovePanelTab(active, target)
						c.Invalidate()
						return
					}
				}
			}
			if active != "" && s.panelAction(c, i18n.L("关闭当前标签页"), "x") {
				s.panelMoreOpen = false
				s.ClosePanelTab(active)
				c.Invalidate()
			}
			if tabs := s.panelTabsOn(side); len(tabs) > 0 && s.panelAction(c, i18n.L("关闭所有标签页"), "x") {
				s.panelMoreOpen = false
				for _, tab := range tabs {
					s.ClosePanelTab(tab.Id)
				}
				c.Invalidate()
			}
			if side == panelRight && s.panelAction(c, i18n.L("关闭右侧面板"), "x") {
				s.panelMoreOpen = false
				s.panels[side].open = false
				s.Maximized = ""
				c.Invalidate()
			}
		})
	})
}

func panelMoveLabel(side panelSide) string {
	switch side {
	case panelLeft:
		return i18n.L("移到左侧")
	case panelTop:
		return i18n.L("移到上方")
	case panelBottom:
		return i18n.L("移到下方")
	default:
		return i18n.L("移到右侧")
	}
}

func (s *Shell) panelAction(c *ui.Context, label, glyph string) bool {
	item := ui.ButtonBase(c).FillWidth().Height(28).Padding(0, 7).Radius(6).
		AlignItems(ui.Center).Gap(7).Label(label)
	item.Children(func() {
		ui.Icon(c, Glyph(glyph)).Size(12, 12).TextColor(colTertiary)
		ui.Text(c, label).FontSize(11).TextColor(colSecondary)
	})
	return item.Clicked()
}

func (s *Shell) panelEmpty(c *ui.Context, side panelSide) {
	candidates := s.panelCandidates()
	ui.Column(c).Fill().Center().Gap(8).Children(func() {
		ui.Icon(c, Glyph("panel-right")).Size(22, 22).TextColor(colTertiary)
		ui.Text(c, i18n.L("打开一个工具")).FontSize(12).Bold().TextColor(colText)
		ui.Text(c, i18n.L("文件、浏览器、终端和子代理会在这里成为标签页。")).
			FontSize(10.5).TextColor(colTertiary)
		ui.Row(c).Gap(5).Wrap().Justify(ui.Center).Children(func() {
			for _, info := range candidates {
				b := ui.ButtonBase(c).Height(28).Padding(0, 8).Radius(7).
					Border(1, colBorderStrong).Background(colSubtle).
					AlignItems(ui.Center).Gap(5).Label(s.panelTitle(info))
				b.Children(func() {
					ui.Icon(c, Glyph(panelGlyph(info.Kind))).Size(12, 12).TextColor(colTertiary)
					ui.Text(c, s.panelTitle(info)).FontSize(11).TextColor(colSecondary)
				})
				if b.Clicked() {
					s.OpenPanelTabAt(info.Id, side)
					c.Invalidate()
				}
			}
		})
	})
}

// maximized draws the active pane's side over the whole workspace.
func (s *Shell) maximized(c *ui.Context) {
	side := s.sideOf(s.Maximized)
	tabs := s.panelTabsOn(side)
	if len(tabs) == 0 {
		s.Maximized = ""
		s.workspace(c)
		return
	}
	s.panel(c, tabs, true, side)
}
