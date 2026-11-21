package shell

import (
	"fmt"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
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
		ui.Spacer(c).Grow(1)
		iconButton(c, "panel", "Toggle dock", len(s.dockPanes()) > 0, false, 26, func() {
			s.ToggleDock()
			c.Invalidate()
		})
		panes := iconButton(c, "more", "Panes", false, false, 26, nil)
		panes.Menu(func(m *ui.Menu) {
			for _, item := range []struct {
				label string
				kind  protocol.PaneKind
			}{
				{"Files", protocol.PaneKindFiles},
				{"Browser", protocol.PaneKindBrowser},
				{"Terminal", protocol.PaneKindTerminal},
			} {
				if m.Item(item.label).Chosen() {
					s.ShowKind(item.kind)
					c.Invalidate()
				}
			}
		})
	})
}

func (s *Shell) activeSpaceName() string {
	if space, ok := s.Active(); ok && strings.TrimSpace(space.Name) != "" {
		return space.Name
	}
	return "odela"
}

// ShowKind reveals and focuses the first pane of a kind, as the header's pane
// menu does.
func (s *Shell) ShowKind(kind protocol.PaneKind) bool {
	for _, info := range s.Registry.Infos() {
		if info.Kind == kind {
			s.SetVisible(info.Id, true)
			return s.Focus(info.Id)
		}
	}
	return false
}

// ToggleDock hides every visible dock pane, or opens files when the dock is
// empty. It is the chat header's dock control.
func (s *Shell) ToggleDock() {
	dock := s.dockPanes()
	if len(dock) == 0 {
		if !s.ShowKind(protocol.PaneKindFiles) {
			for _, info := range s.Registry.Infos() {
				if info.Kind != protocol.PaneKindChat {
					s.SetVisible(info.Id, true)
					s.Focus(info.Id)
					return
				}
			}
		}
		return
	}
	for _, info := range dock {
		s.SetVisible(info.Id, false)
	}
	s.Maximized = ""
}
