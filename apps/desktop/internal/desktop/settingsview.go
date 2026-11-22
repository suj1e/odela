package desktop

import "github.com/egoist/mygo/ui"

// settingsView is a page modal over the still-visible shell state.
func (a *App) settingsView(c *ui.Context) {
	open := a.showSettings
	ui.Modal(c, &open, func() {
		t := c.Theme()
		ui.Column(c).Width(640).Height(560).Radius(12).
			Background(t.Background).Border(1, t.Border).Clip().Children(func() {
			a.prefs.SetBack(func() {
				open = false
				c.Invalidate()
			})
			a.prefs.View(c)
		})
	})
	a.showSettings = open
}
