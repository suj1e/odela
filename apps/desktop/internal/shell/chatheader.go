package shell

import (
	"strings"

	"github.com/egoist/mygo/ui"
)

func (s *Shell) chatHeader(c *ui.Context) {
	space := s.activeSpaceName()
	ui.Row(c).FillWidth().Height(44).Padding(0, 14).Gap(8).AlignItems(ui.Center).Children(func() {
		ui.Text(c, space).FontSize(12).Bold().TextColor(colText)
		if branch := strings.TrimSpace(s.Session.Branch); branch != "" {
			ui.Row(c).Gap(4).AlignItems(ui.Center).Children(func() {
				ui.Icon(c, Glyph("branch")).Size(11, 11).TextColor(colTertiary)
				ui.Text(c, branch).FontSize(10.5).TextColor(colTertiary)
			})
		}
		ui.Spacer(c).Grow(1)
		s.panelToggle(c)
	})
}

// panelToggle opens or closes the right panel. Tabs stay mounted while the
// panel is closed, so reopening restores the last active surface.
func (s *Shell) panelToggle(c *ui.Context) {
	iconButton(c, "panel-right", "Panel", s.panels[panelRight].open, false, 28, func() {
		s.TogglePanel()
		c.Invalidate()
	})
}

func (s *Shell) activeSpaceName() string {
	if space, ok := s.Active(); ok && strings.TrimSpace(space.Name) != "" {
		return space.Name
	}
	return "odela"
}
