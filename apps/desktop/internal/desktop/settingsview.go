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
				a.settingsTabButton(c, 0, i18n.L("设置"))
				a.settingsTabButton(c, 1, i18n.T("账号", "Accounts"))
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

func (a *App) settingsTabButton(c *ui.Context, tab int, label string) {
	t := c.Theme()
	b := ui.ButtonBase(c).Height(30).Padding(0, 10).Radius(7).
		AlignItems(ui.Center).Label(label)
	b.Children(func() {
		color := t.TextMuted
		if a.settingsTab == tab {
			color = t.Text
		}
		ui.Text(c, label).FontSize(12.5).TextColor(color)
	})
	if a.settingsTab == tab {
		b.Background(t.SurfaceHover)
		b.BorderWidth(0, 0, 2, 0).BorderColor(t.Accent)
	} else if b.Hovered() {
		b.Background(t.SurfaceHover)
	}
	if b.Clicked() {
		a.settingsTab = tab
		if tab == 1 {
			a.ensureAuthLoaded()
		}
		c.Invalidate()
	}
}
