package desktop

import (
	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// popoutPane moves a tab into its own native window. Browser panes stay in the
// main window because their WebView is attached to that window; closing the
// popout puts the tab back on the side it came from.
func (a *App) popoutPane(id string) bool {
	pane, ok := a.shell.Registry.Pane(id)
	if !ok || pane.Kind() == protocol.PaneKindBrowser {
		return false
	}
	if existing := a.popouts[id]; existing != nil {
		existing.Show()
		existing.Focus()
		return true
	}
	win := mygo.NewWindow(mygo.WindowOptions{
		Title:     pane.Title(),
		Width:     960,
		Height:    700,
		MinWidth:  360,
		MinHeight: 260,
		Hidden:    true,
		Content: ui.View(func(c *ui.Context) {
			if content, ok := pane.(shell.PaneContent); ok {
				content.Content(c)
				return
			}
			pane.View(c)
		}),
	})
	a.popouts[id] = win
	a.shell.SetVisible(id, false)
	win.OnClosed(func() {
		delete(a.popouts, id)
		if a.shell != nil {
			a.shell.SetVisible(id, true)
			a.shell.Focus(id)
		}
		a.invalidate()
	})
	win.Show()
	win.Focus()
	return true
}
