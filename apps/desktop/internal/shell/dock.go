package shell

import (
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// dockPanes returns visible dock panes in the prototype's fixed order:
// files, browser, terminal. Chat is the canvas and never a card.
func (s *Shell) dockPanes() []protocol.Pane {
	infos := s.Registry.Infos()
	visible := make(map[protocol.PaneKind][]protocol.Pane)
	for _, info := range infos {
		if info.Kind == protocol.PaneKindChat || !info.Visible {
			continue
		}
		visible[info.Kind] = append(visible[info.Kind], info)
	}
	var out []protocol.Pane
	for _, kind := range []protocol.PaneKind{
		protocol.PaneKindFiles,
		protocol.PaneKindBrowser,
		protocol.PaneKindTerminal,
	} {
		out = append(out, visible[kind]...)
		delete(visible, kind)
	}
	for _, info := range infos {
		if info.Kind == protocol.PaneKindChat {
			continue
		}
		if list, ok := visible[info.Kind]; ok {
			out = append(out, list...)
			delete(visible, info.Kind)
		}
	}
	return out
}

func (s *Shell) dock(c *ui.Context, panes []protocol.Pane) {
	w, h := c.Size()
	workspace := maxf(w-w*s.SidebarPercent/100, 1)
	dockWidth := workspace * s.DockPercent / 100
	grid := len(panes) >= 3 && dockWidth >= 420
	rows := len(panes)
	if grid {
		rows = (len(panes) + 1) / 2
	}
	avail := maxf(h-40-16, 150)
	cardH := (avail - 8*float32(rows-1)) / float32(rows)
	cardH = maxf(cardH, 150)

	ui.Column(c).Fill().Background(colFrame).Padding(8).Children(func() {
		ui.Scroll(c).Grow(1).FillWidth().Children(func() {
			ui.Column(c).FillWidth().Gap(8).Children(func() {
				if !grid {
					for _, info := range panes {
						s.card(c, info, cardH, false, false)
					}
					return
				}
				for i := 0; i < len(panes); i += 2 {
					ui.Row(c).FillWidth().Gap(8).Children(func() {
						s.card(c, panes[i], cardH, false, true)
						if i+1 < len(panes) {
							s.card(c, panes[i+1], cardH, false, true)
						}
					})
				}
			})
		})
	})
}

func (s *Shell) maximized(c *ui.Context) {
	info, ok := s.paneInfo(s.Maximized)
	if !ok || !info.Visible {
		s.Maximized = ""
		s.workspace(c)
		return
	}
	_, h := c.Size()
	ui.Column(c).Fill().Background(colCanvas).Children(func() {
		s.card(c, info, maxf(h-40, 150), true, true)
	})
}

func (s *Shell) card(c *ui.Context, info protocol.Pane, height float32, maximized, grow bool) {
	pane, ok := s.paneByID(info.Id)
	if !ok {
		return
	}
	card := ui.Column(c).Height(height).MinHeight(150).
		Background(colSidebar).Clip().Children(func() {
		s.cardHeader(c, info, maximized)
		ui.Column(c).Grow(1).FillWidth().Children(func() {
			if content, ok := pane.(PaneContent); ok {
				content.Content(c)
				return
			}
			pane.View(c)
		})
	})
	switch {
	case maximized:
		card.FillWidth()
	case grow:
		card.Grow(1)
	default:
		card.FillWidth()
	}
	if maximized {
		return
	}
	card.Border(1, colBorder).Radius(10)
	if info.Focused {
		card.BorderColor(colBorderStrong)
	}
}

func (s *Shell) cardHeader(c *ui.Context, info protocol.Pane, maximized bool) {
	focused := info.Focused && !maximized
	color := colBorder
	background := colSidebar
	if focused || maximized {
		color = colBorderStrong
		background = colSubtle
	}
	header := ui.Row(c).FillWidth().Height(42).Padding(0, 10).Gap(6).
		AlignItems(ui.Center).Background(background).
		BorderWidth(0, 0, 1, 0).BorderColor(color)
	header.Children(func() {
		ui.Text(c, info.Title).FontSize(12).Bold().TextColor(colText).SingleLine()
		ui.Text(c, string(info.Kind)).FontSize(10).TextColor(colTertiary)
		ui.Spacer(c).Grow(1)
		s.grip(c)
		if maximized {
			iconButton(c, "collapse", "Restore pane", true, false, 26, func() {
				s.Maximized = ""
				c.Invalidate()
			})
		} else {
			iconButton(c, "expand", "Maximize pane", false, false, 26, func() {
				s.Maximized = info.Id
				c.Invalidate()
			})
		}
		iconButton(c, "x", "Close "+string(info.Kind)+" pane", false, false, 26, func() {
			s.HidePane(info.Id)
			c.Invalidate()
		})
	})
	header.OnClick(func() {
		if s.Registry.Focus(info.Id) {
			c.Invalidate()
		}
	})
}

// grip drags the dock width horizontally and resets it to 40% on a double
// click, as the prototype's pane-head grip.
func (s *Shell) grip(c *ui.Context) {
	b := ui.ButtonBase(c).Size(30, 20).Radius(5).
		Absolute().LeftPercent(50).Top(11).TranslatePercent(-50, 0).
		AlignItems(ui.Center).Justify(ui.Center).Label("Resize panes")
	b.Children(func() {
		ui.Icon(c, Glyph("grip")).Size(14, 14).TextColor(colTertiary)
	})
	if b.Hovered() {
		b.Background(colHover)
	}
	if dx, _, ok := b.Dragged(); ok && dx != 0 {
		w, _ := c.Size()
		workspace := maxf(w-w*s.SidebarPercent/100, 1)
		s.DockPercent -= dx / workspace * 100
		s.clampDockTo(workspace)
		c.Invalidate()
	}
	if b.DoubleClicked() {
		s.DockPercent = 40
		w, _ := c.Size()
		s.clampDockTo(maxf(w-w*s.SidebarPercent/100, 1))
		c.Invalidate()
	}
}
