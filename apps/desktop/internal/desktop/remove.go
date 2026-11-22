package desktop

import (
	"fmt"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

func (a *App) promptRemove(ids []string, label string) {
	if len(ids) == 0 {
		return
	}
	a.removeIDs = append([]string(nil), ids...)
	a.removeLabel = label
	a.showRemove = true
	a.invalidate()
}

// removeView confirms removing sidebar entries without touching core's
// session records or native transcript files.
func (a *App) removeView(c *ui.Context) {
	open := a.showRemove
	ui.Modal(c, &open, func() {
		t := c.Theme()
		ui.Column(c).Width(400).Padding(18, 20).Gap(10).Radius(12).
			Background(t.Background).Border(1, t.Border).Children(func() {
			ui.Text(c, fmt.Sprintf(i18n.L("移除 “%s”？"), a.removeLabel)).
				FontSize(16).Bold()
			ui.Text(c, i18n.L("只会从侧边栏移除，不会删除 core 中的会话记录或原生 transcript。")).
				FontSize(11.5).TextColor(t.TextMuted)
			ui.Row(c).FillWidth().Gap(8).Justify(ui.End).Children(func() {
				if ui.Button(c, i18n.L("取消")).FontSize(11).Clicked() {
					open = false
				}
				remove := ui.ButtonBase(c).Height(28).Padding(0, 12).Radius(7).
					AlignItems(ui.Center).Background(t.Danger).Label(i18n.L("移除"))
				remove.Children(func() {
					ui.Text(c, i18n.L("移除")).FontSize(11).TextColor(t.AccentText)
				})
				if remove.Clicked() {
					a.removeSpaces(a.removeIDs)
					open = false
				}
			})
		})
	})
	a.showRemove = open
}

func (a *App) removeSpaces(ids []string) {
	remove := make(map[string]bool, len(ids))
	for _, id := range ids {
		remove[id] = true
	}
	activeRemoved := remove[a.activeSpace]
	next := a.spaces[:0]
	for _, space := range a.spaces {
		if !remove[space.ID] {
			next = append(next, space)
		}
	}
	a.spaces = next
	a.removeIDs = nil
	if activeRemoved {
		if len(a.spaces) > 0 {
			a.activeSpace = a.spaces[0].ID
			a.activateSpace(a.activeSpace)
			return
		}
		a.activeSpace = ""
		a.session = ""
		a.shell.SetActiveSpace("")
		a.shell.SetSpaces(nil, "")
		if setter, ok := a.chat.(interface{ SetSession(string) }); ok {
			setter.SetSession("")
		}
	}
	a.shell.SetSpaces(a.spaces, a.activeSpace)
	a.saveSpaces()
	a.invalidate()
}
