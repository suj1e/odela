package desktop

import (
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

// settingsView is a page modal over the still-visible shell state. Preferences
// and accounts share the modal so auth does not become a second settings pane.
func (a *App) settingsView(c *ui.Context) {
	open := a.showSettings
	ui.Modal(c, &open, func() {
		t := c.Theme()
		ui.Column(c).Width(640).Height(560).Radius(12).
			Background(t.Background).Border(1, t.Border).Clip().Children(func() {
			ui.Row(c).FillWidth().Height(40).Padding(0, 12).Gap(4).
				AlignItems(ui.Center).BorderWidth(0, 0, 1, 0).
				BorderColor(t.Border).Children(func() {
				selected := a.settingsTab
				tabs := ui.TabsBase(c, &selected, 2)
				tabs.List.Gap(4).Children(func() {
					for i, label := range []string{i18n.L("设置"), i18n.T("账号", "Accounts")} {
						tab := tabs.Tab(i).Height(30).Padding(0, 10).Radius(7).
							AlignItems(ui.Center).Label(label)
						if i == selected {
							tab.Background(t.SurfaceHover)
							tab.BorderWidth(0, 0, 2, 0).BorderColor(t.Accent)
						} else if tab.Hovered() {
							tab.Background(t.SurfaceHover)
						}
						tab.Children(func() {
							color := t.TextMuted
							if i == selected {
								color = t.Text
							}
							ui.Text(c, label).FontSize(12.5).TextColor(color)
						})
					}
				})
				if tabs.List.Changed() {
					a.settingsTab = selected
					if selected == 1 {
						a.ensureAuthLoaded()
					}
					c.Invalidate()
				}
				ui.Spacer(c).Grow(1)
			})
			ui.Column(c).Grow(1).FillWidth().Children(func() {
				if a.settingsTab == 1 {
					a.authSettings(c)
					return
				}
				a.prefs.SetBack(func() {
					open = false
					c.Invalidate()
				})
				a.prefs.View(c)
			})
		})
	})
	a.showSettings = open
}

