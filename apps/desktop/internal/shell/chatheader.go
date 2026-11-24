package shell

import (
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

func (s *Shell) chatHeader(c *ui.Context) {
	title := strings.TrimSpace(s.Session.Title)
	if title == "" || title == s.activeSpaceName() {
		title = i18n.L("对话")
	}
	ui.Row(c).FillWidth().Height(44).Padding(0, 14).Gap(8).AlignItems(ui.Center).Children(func() {
		ui.Text(c, title).FontSize(12).Bold().TextColor(colText).
			MaxWidth(420).SingleLine().Ellipsis("…").Tooltip(title)
		ui.Spacer(c).Grow(1)
		s.panelToggle(c)
	})
}

func (s *Shell) activeSpaceName() string {
	if space, ok := s.Active(); ok && strings.TrimSpace(space.Name) != "" {
		return space.Name
	}
	return "odela"
}

// panelToggle opens or closes the right panel. Tabs stay mounted while the
// panel is closed, so reopening restores the last active surface.
func (s *Shell) panelToggle(c *ui.Context) {
	iconButton(c, "panel-right", "Panel", s.panels[panelRight].open, false, 28, func() {
		s.TogglePanel()
		c.Invalidate()
	})
}
