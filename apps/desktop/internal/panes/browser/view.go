package browser

import (
	"fmt"
	"net/url"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

// palette is the prototype's card chrome. The dock card is dark by design;
// a light system theme keeps readable text on its own surface colors.
type palette struct {
	surface  ui.Color
	field    ui.Color
	selected ui.Color
	border   ui.Color
	text     ui.Color
	muted    ui.Color
	faint    ui.Color
	focus    ui.Color
}

func paletteFor(t *ui.Theme) palette {
	if !t.Dark {
		return palette{
			surface:  t.Surface,
			field:    t.Surface,
			selected: t.SurfacePressed,
			border:   t.Border,
			text:     t.Text,
			muted:    t.TextMuted,
			faint:    t.TextMuted,
			focus:    t.Focus,
		}
	}
	return palette{
		surface:  ui.Hex("#1b1b1a"),
		field:    ui.Hex("#242423"),
		selected: ui.Hex("#333330"),
		border:   ui.Hex("#343431"),
		text:     ui.Hex("#f1f1ee"),
		muted:    ui.Hex("#b3b3ad"),
		faint:    ui.Hex("#969690"),
		focus:    ui.Hex("#82b5ff"),
	}
}

// tabView is the immutable snapshot of a tab used while building one frame.
type tabView struct {
	id    string
	title string
	url   string
	zoom  float64
	page  tabPage
}

// View implements shell.Pane. It draws the pane on its own for tests and for a
// window that puts it directly in the layout.
func (p *Pane) View(c *ui.Context) {
	p.Content(c)
}

// Content implements shell.PaneContent: just the card body, below the header
// the shell draws. It is the same body View builds.
func (p *Pane) Content(c *ui.Context) {
	p.mu.Lock()
	p.lastCtx = c
	p.mu.Unlock()
	p.flushPendingOpens()

	t := c.Theme()
	pal := paletteFor(t)
	p.mu.Lock()
	tabs := make([]tabView, 0, len(p.tabs))
	for _, tab := range p.tabs {
		tabs = append(tabs, tabView{
			id:    tab.id,
			title: tab.title,
			url:   tab.url,
			zoom:  tab.zoom,
			page:  tab.page,
		})
	}
	activeID := p.active
	address := p.address
	lastError := p.lastError
	findMatches := p.findMatches
	p.mu.Unlock()

	var active *tabView
	for i := range tabs {
		if tabs[i].id == activeID {
			active = &tabs[i]
			break
		}
	}

	ui.Column(c).Fill().Background(pal.surface).FontSize(13).Children(func() {
		if len(tabs) > 1 {
			p.tabStrip(c, pal, tabs, activeID)
		}
		p.toolbar(c, pal, active, address, len(tabs))
		ui.FindBar(c, &p.findOpen, &p.findQuery, findMatches, &p.findCurrent)
		if lastError != "" {
			ui.Text(c, lastError).FontSize(11).TextColor(t.Danger).
				Padding(0, 8, 4, 8).FillWidth()
		}
		ui.Row(c).Grow(1).FillWidth().Padding(0, 8, 8, 8).Children(func() {
			if active != nil && active.page != nil {
				ui.Row(c).Fill().Border(1, pal.border).Radius(8).Padding(1).
					Children(func() {
						ui.WebView(c, active.page.Native()).Fill().Radius(7)
					})
			} else {
				p.emptyState(c, pal)
			}
		})
	})

	// The find bar mutates findOpen, findQuery and findCurrent while it
	// builds. Run the search after building so the page and count follow the
	// field.
	p.applyFind()
	p.processCaptures(c)
}

// tabStrip shows the open tabs once there is more than one: one bordered card
// is the prototype's default, so a single tab needs no strip.
func (p *Pane) tabStrip(c *ui.Context, pal palette, tabs []tabView, activeID string) {
	selected := 0
	for i, tab := range tabs {
		if tab.id == activeID {
			selected = i
			break
		}
	}
	ui.Row(c).FillWidth().Padding(6, 8, 0, 8).Gap(4).AlignItems(ui.Center).
		Children(func() {
			list := ui.TabsBase(c, &selected, len(tabs))
			list.List.Gap(4).AlignItems(ui.Center).Children(func() {
				for i, tab := range tabs {
					label := tabLabel(tab)
					b := list.Tab(i).Height(24).MaxWidth(180).
						Padding(0, 7).Radius(6).AlignItems(ui.Center).Label(label)
					if tab.id == activeID {
						b.Background(pal.selected)
					}
					b.Children(func() {
						color := pal.faint
						if tab.id == activeID {
							color = pal.text
						}
						ui.Text(c, label).FontSize(11).TextColor(color).SingleLine()
					})
				}
			})
			if list.List.Changed() && selected >= 0 && selected < len(tabs) {
				p.SelectTab(tabs[selected].id)
				c.Invalidate()
			}
			ui.Spacer(c).Grow(1)
			if activeID != "" {
				if p.iconButton(c, pal, "×", false).Clicked() {
					p.CloseTab(activeID)
					c.Invalidate()
				}
			}
		})
}

// toolbar is the prototype's compact address row for navigation, with find,
// zoom and tab actions on a slim second row so the address keeps the width.
func (p *Pane) toolbar(c *ui.Context, pal palette, active *tabView, address string, tabCount int) {
	canBack, canForward, loading := false, false, false
	if active != nil && active.page != nil {
		canBack = active.page.CanGoBack()
		canForward = active.page.CanGoForward()
		loading = active.page.IsLoading()
	}
	ui.Row(c).FillWidth().Padding(8, 8, 2, 8).Gap(4).AlignItems(ui.Center).
		Children(func() {
			if p.iconButton(c, pal, "◀", !canBack).Clicked() && active != nil {
				active.page.GoBack()
				c.Invalidate()
			}
			if p.iconButton(c, pal, "▶", !canForward).Clicked() && active != nil {
				active.page.GoForward()
				c.Invalidate()
			}
			reloadLabel := "⟳"
			if loading {
				reloadLabel = "…"
			}
			if p.iconButton(c, pal, reloadLabel, active == nil).Clicked() && active != nil {
				active.page.Reload()
				c.Invalidate()
			}
			field := ui.TextInput(c, &address).Grow(1).Height(26).FontSize(11).
				Background(pal.field).TextColor(pal.text).Border(1, pal.border).
				Radius(7).PaddingX(8).FocusRingColor(pal.focus)
			if field.Changed() {
				p.storeAddress(address)
			}
			if field.Submitted() {
				p.submitAddress(address)
				c.Invalidate()
			}
			if p.labelButton(c, pal, i18n.L("转到"), active == nil, 38).Clicked() {
				p.submitAddress(address)
				c.Invalidate()
			}
		})

	zoom := 100
	if active != nil {
		zoom = int(active.zoom*100 + 0.5)
	}
	ui.Row(c).FillWidth().Padding(0, 8, 6, 8).Gap(4).AlignItems(ui.Center).
		Children(func() {
			if p.labelButton(c, pal, i18n.L("查找"), active == nil, 38).Clicked() {
				p.findOpen = true
			}
			ui.Spacer(c).Grow(1)
			if p.iconButton(c, pal, "−", active == nil).Clicked() {
				if _, err := p.Zoom(max(50, zoom-10)); err != nil {
					p.setError(err.Error())
				}
				c.Invalidate()
			}
			ui.Text(c, fmt.Sprintf("%d%%", zoom)).FontSize(10.5).
				TextColor(pal.faint).Width(34).TextAlign(ui.Center)
			if p.iconButton(c, pal, "+", active == nil).Clicked() {
				if _, err := p.Zoom(min(300, zoom+10)); err != nil {
					p.setError(err.Error())
				}
				c.Invalidate()
			}
			if p.iconButton(c, pal, "＋", false).Clicked() {
				if _, err := p.NewTab(""); err != nil {
					p.setError(err.Error())
				}
				c.Invalidate()
			}
			// With one tab the strip is hidden, so its close control lives here.
			if tabCount < 2 && active != nil {
				if p.iconButton(c, pal, "×", false).Clicked() {
					p.CloseTab(active.id)
					c.Invalidate()
				}
			}
		})
}

// emptyState is the prototype's browser page: a heading, one line of copy and
// the untrusted-page note in a small card.
func (p *Pane) emptyState(c *ui.Context, pal palette) {
	ui.Column(c).Fill().Padding(14, 10).Gap(6).Children(func() {
		ui.Text(c, i18n.L("浏览器尚未就绪")).FontSize(17).Bold().TextColor(pal.text)
		ui.Text(c, i18n.L("窗口就绪并打开标签页后显示页面")).FontSize(11.5).TextColor(pal.muted)
		ui.Column(c).Padding(9).Gap(3).Background(pal.field).
			Border(1, pal.border).Radius(8).Children(func() {
			ui.Text(c, i18n.L("页面以不受信任方式加载")).FontSize(11).TextColor(pal.muted)
			ui.Text(c, i18n.L("仅允许无凭据的 HTTP(S) 导航；每个标签页与项目绑定。")).
				FontSize(11).TextColor(pal.faint)
		})
	})
}

func (p *Pane) iconButton(c *ui.Context, pal palette, label string, disabled bool) ui.Element {
	return ui.Button(c, label).Width(24).Height(26).FontSize(12).Padding(0).
		Background(ui.Transparent).TextColor(pal.muted).BorderWidth(0).
		Radius(6).FocusRingColor(pal.focus).Disabled(disabled)
}

func (p *Pane) labelButton(c *ui.Context, pal palette, label string, disabled bool, width float32) ui.Element {
	return ui.Button(c, label).Width(width).Height(26).FontSize(11).Padding(0).
		Background(ui.Transparent).TextColor(pal.muted).BorderWidth(0).
		Radius(6).FocusRingColor(pal.focus).Disabled(disabled)
}

func (p *Pane) storeAddress(address string) {
	p.mu.Lock()
	p.address = address
	p.mu.Unlock()
}

func (p *Pane) submitAddress(address string) {
	if _, err := p.Navigate(address); err != nil {
		p.setError(err.Error())
	}
}

// applyFind runs FindInPage when the bar's query or current match changed.
func (p *Pane) applyFind() {
	p.mu.Lock()
	open := p.findOpen
	query := p.findQuery
	current := p.findCurrent
	lastQuery := p.lastFindQuery
	lastCurrent := p.lastFindCurrent
	p.mu.Unlock()

	if !open {
		if lastQuery != "" {
			if active, err := p.activeTab(""); err == nil {
				active.page.StopFindInPage()
			}
			p.mu.Lock()
			p.findMatches = 0
			p.findCurrent = 0
			p.lastFindQuery = ""
			p.lastFindCurrent = 0
			p.mu.Unlock()
		}
		return
	}
	if query == lastQuery && current == lastCurrent && lastQuery != "" {
		return
	}
	if query == "" {
		if lastQuery != "" {
			if active, err := p.activeTab(""); err == nil {
				active.page.StopFindInPage()
			}
			p.mu.Lock()
			p.findMatches = 0
			p.findCurrent = 0
			p.lastFindQuery = ""
			p.lastFindCurrent = 0
			p.mu.Unlock()
		}
		return
	}
	opts := mygo.FindOptions{
		Backward: current < lastCurrent,
		FindNext: query == lastQuery && current != lastCurrent,
	}
	active, err := p.activeTab("")
	if err != nil {
		return
	}
	res, err := active.page.FindInPage(query, opts)
	if err != nil {
		p.setError(fmt.Sprintf("查找失败：%v", err))
		return
	}
	p.mu.Lock()
	p.findMatches = res.Matches
	p.lastFindQuery = query
	p.lastFindCurrent = current
	if current >= res.Matches {
		p.findCurrent = max(0, res.Matches-1)
	}
	p.mu.Unlock()
	p.invalidate()
}

func tabLabel(t tabView) string {
	if t.title != "" {
		return t.title
	}
	if t.url != "" && t.url != "about:blank" {
		if u, err := url.Parse(t.url); err == nil && u.Host != "" {
			return u.Host
		}
		return t.url
	}
	return i18n.L("新标签页")
}
