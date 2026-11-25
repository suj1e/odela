package desktop

import (
	"sort"
	"strings"
	"unicode"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/actions"
	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

type paletteItem struct {
	kind   string
	label  string
	detail string
	keys   string
	score  int
	run    func()
}

func (a *App) openPalette() {
	a.paletteOpen = true
	a.paletteQuery = ""
	a.paletteIndex = 0
}

func (a *App) registerActionShortcuts(c *ui.Context) {
	if a.prefs != nil && a.prefs.Recording() {
		return
	}
	overrides := a.shortcutOverrides()
	for _, action := range actions.All {
		mods, key, ok := actions.Parse(actions.Keys(action, overrides))
		if !ok {
			continue
		}
		id := action.ID
		c.OnWindowShortcut(mods, key, func() {
			if a.paletteOpen {
				return
			}
			a.runAction(c, id)
			c.Invalidate()
		})
	}
}

func (a *App) paletteView(c *ui.Context) {
	if !a.paletteOpen {
		return
	}
	items := a.paletteItems()
	a.paletteIndex = min(max(a.paletteIndex, 0), max(len(items)-1, 0))
	chosen := -1
	t := c.Theme()
	ui.DialogBase(c, &a.paletteOpen, func(backdrop, panel ui.Element) {
		backdrop.Background(ui.RGBA(0, 0, 0, 0.52))
		panel.Width(620).MaxWidthPercent(92).MaxHeight(460).Radius(14).Clip().
			Background(t.Background).Border(1, t.Border).
			Shadow(0, 24, 60, 0, ui.RGBA(0, 0, 0, 0.45))
		ui.Row(c).FillWidth().Height(50).Padding(0, 16).Gap(10).
			AlignItems(ui.Center).BorderWidth(0, 0, 1, 0).BorderColor(t.Border).
			Children(func() {
				ui.Icon(c, shell.Glyph("list")).Size(15, 15).TextColor(t.TextMuted)
				input := ui.TextInput(c, &a.paletteQuery).Grow(1).FontSize(15).
					Placeholder(i18n.T("搜索会话或操作…", "Search sessions or actions…")).
					Label(i18n.T("命令面板", "Command palette")).
					AutoFocus()
				if input.Changed() {
					a.paletteIndex = 0
					c.Invalidate()
				}
				if c.Shortcut(0, ui.KeyDown) {
					a.paletteIndex = min(a.paletteIndex+1, max(len(items)-1, 0))
					c.Invalidate()
				}
				if c.Shortcut(0, ui.KeyUp) {
					a.paletteIndex = max(a.paletteIndex-1, 0)
					c.Invalidate()
				}
				if (input.Submitted() || c.Shortcut(0, ui.KeyEnter)) && len(items) > 0 {
					chosen = a.paletteIndex
				}
			})
		ui.Scroll(c).Grow(1).MinHeight(0).Padding(6).
			TrackScroll(&a.paletteScroll).Children(func() {
			if len(items) == 0 {
				ui.Text(c, i18n.T("没有匹配项", "No matches")).
					FontSize(12).TextColor(t.TextMuted).Padding(12, 12)
				return
			}
			lastKind := ""
			for i, item := range items {
				if a.paletteQuery == "" && item.kind != lastKind {
					ui.Text(c, paletteKindLabel(item.kind)).FontSize(10).
						TextColor(t.TextMuted).Padding(10, 8, 3, 10)
				}
				lastKind = item.kind
				row := ui.Row(c).FillWidth().Height(38).Padding(0, 10).
					Gap(10).AlignItems(ui.Center).Radius(8)
				if i == a.paletteIndex {
					row.Background(t.SurfaceHover)
					row.BorderWidth(0, 0, 0, 2).BorderColor(t.Accent)
				} else if row.Hovered() {
					row.Background(t.SurfaceHover)
				}
				if row.Clicked() {
					chosen = i
				}
				row.Children(func() {
					if item.kind == "session" {
						ui.Icon(c, shell.Glyph("bot")).Size(13, 13).TextColor(t.TextMuted)
					} else {
						ui.Icon(c, shell.Glyph("arrow-up")).Size(12, 12).TextColor(t.TextMuted)
					}
					ui.Text(c, item.label).FontSize(12.5).TextColor(t.Text).
						SingleLine().Ellipsis("…").Shrink(0).MaxWidth(260)
					ui.Text(c, item.detail).FontSize(11).TextColor(t.TextMuted).
						SingleLine().Ellipsis("…").Grow(1).MinWidth(0)
					if item.keys != "" {
						ui.Text(c, actions.Glyphs(item.keys)).FontSize(9.5).
							TextColor(t.TextMuted).FontFeatures("tnum")
					}
				})
			}
		})
	})
	if chosen >= 0 && chosen < len(items) {
		a.paletteOpen = false
		items[chosen].run()
		c.Invalidate()
	}
}

func paletteKindLabel(kind string) string {
	if kind == "session" {
		return i18n.T("会话", "Sessions")
	}
	return i18n.T("操作", "Actions")
}

func (a *App) shortcutOverrides() map[string]string {
	if a.prefs == nil {
		return nil
	}
	return a.prefs.Settings().Shortcuts
}

func (a *App) paletteItems() []paletteItem {
	items := make([]paletteItem, 0, len(actions.All)+len(a.spaces))
	for _, action := range actions.All {
		action := action
		items = append(items, paletteItem{
			kind:   "action",
			label:  action.Label(),
			detail: "",
			keys:   actions.Keys(action, a.shortcutOverrides()),
			run:    func() { a.runAction(a.uiContext(), action.ID) },
		})
	}
	for _, space := range a.spaces {
		space := space
		items = append(items, paletteItem{
			kind:   "session",
			label:  space.Name,
			detail: paletteSessionDetail(space),
			run:    func() { a.activateSpace(space.ID) },
		})
	}
	if strings.TrimSpace(a.paletteQuery) == "" {
		return items
	}
	filtered := items[:0]
	for _, item := range items {
		score := paletteScore(a.paletteQuery, item.label+" "+item.detail)
		if score < 0 {
			continue
		}
		item.score = score
		filtered = append(filtered, item)
	}
	sort.SliceStable(filtered, func(i, j int) bool { return filtered[i].score > filtered[j].score })
	return filtered
}

func (a *App) uiContext() *ui.Context {
	a.uiMu.RLock()
	defer a.uiMu.RUnlock()
	return a.uiCtx
}

func paletteSessionDetail(space shell.Space) string {
	detail := space.Path
	if detail == "" {
		detail = space.Harness
	}
	switch space.State {
	case shell.SessionBlocked:
		return i18n.L("等待") + " · " + detail
	case shell.SessionError:
		return i18n.L("错误") + " · " + detail
	case shell.SessionWorking:
		return i18n.L("运行") + " · " + detail
	case shell.SessionDone:
		return i18n.L("完成") + " · " + detail
	default:
		return detail
	}
}

// paletteScore scores query as a subsequence of value. Word starts and runs
// score higher; -1 means no match.
func paletteScore(query, value string) int {
	q := []rune(strings.ToLower(query))
	v := []rune(strings.ToLower(value))
	if len(q) == 0 {
		return 0
	}
	score, qi, run := 0, 0, 0
	for i := 0; i < len(v) && qi < len(q); i++ {
		if q[qi] == ' ' {
			qi++
			continue
		}
		if v[i] == q[qi] {
			bonus := 1
			if i == 0 || !unicode.IsLetter(v[i-1]) && !unicode.IsDigit(v[i-1]) {
				bonus += 6
			}
			run++
			score += bonus + run*2
			qi++
		} else {
			run = 0
		}
	}
	if qi < len(q) {
		return -1
	}
	return score*10 - len(v)
}

func (a *App) runAction(c *ui.Context, id string) {
	switch id {
	case "palette.open":
		a.openPalette()
	case "settings.open":
		a.showSettings = true
		a.settingsTab = 0
	case "session.attention":
		a.shell.JumpToAttention()
	case "session.next":
		a.shell.SelectRelative(1)
	case "session.previous":
		a.shell.SelectRelative(-1)
	case "sidebar.toggle":
		a.shell.ToggleSidebar()
	case "space.add":
		if c != nil {
			a.openAddSpace(c)
		}
	case "pane.files":
		a.shell.OpenPanelTab(a.files.ID())
	case "pane.browser":
		a.shell.OpenPanelTab(a.browser.ID())
	case "pane.terminal":
		a.shell.OpenPanelTab(a.terminal.ID())
	case "pane.subagents":
		a.shell.OpenPanelTab(a.subagents.ID())
	}
}
