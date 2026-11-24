package shell

import (
	"fmt"
	"strings"

	"github.com/egoist/mygo/ui"
)

func (s *Shell) chatHeader(c *ui.Context) {
	harness := harnessLabel(s.Session.Harness)
	space := s.activeSpaceName()
	ui.Row(c).FillWidth().Height(44).Padding(0, 14).Gap(8).AlignItems(ui.Center).Children(func() {
		ui.Text(c, fmt.Sprintf("%s · %s", space, harness)).
			FontSize(12).Bold().TextColor(colText)
		if branch := strings.TrimSpace(s.Session.Branch); branch != "" {
			ui.Row(c).Gap(4).AlignItems(ui.Center).Children(func() {
				ui.Icon(c, Glyph("branch")).Size(11, 11).TextColor(colTertiary)
				ui.Text(c, branch).FontSize(10.5).TextColor(colTertiary)
			})
		}
		if pane, ok := s.paneByID("chat"); ok {
			if actions, ok := pane.(HeaderActions); ok {
				ui.Spacer(c).Grow(1)
				actions.HeaderActions(c)
			}
		}
	})
}

func (s *Shell) activeSpaceName() string {
	if space, ok := s.Active(); ok && strings.TrimSpace(space.Name) != "" {
		return space.Name
	}
	return "odela"
}
