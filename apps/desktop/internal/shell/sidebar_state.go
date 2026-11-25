package shell

import (
	"fmt"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

func (s *Shell) sidebarFooter(c *ui.Context) {
	if s.Collapsed || len(s.Spaces) == 0 {
		return
	}
	type chip struct {
		state SessionState
		label string
		count int
	}
	chips := []chip{
		{SessionBlocked, i18n.T("等待", "Waiting"), 0},
		{SessionError, i18n.T("错误", "Error"), 0},
		{SessionWorking, i18n.T("运行", "Working"), 0},
		{SessionDone, i18n.T("完成", "Done"), 0},
	}
	for _, space := range s.Spaces {
		state := normalizedState(space.State)
		for i := range chips {
			if chips[i].state == state {
				chips[i].count++
				break
			}
		}
	}
	ui.Row(c).FillWidth().Height(28).Shrink(0).Padding(0, 8, 4, 8).
		Gap(4).AlignItems(ui.Center).Children(func() {
		for _, item := range chips {
			if item.count == 0 {
				continue
			}
			b := ui.ButtonBase(c).Height(20).Padding(0, 6).Radius(5).
				Gap(4).AlignItems(ui.Center).
				Label(item.label + " " + fmt.Sprintf("%d", item.count))
			b.Children(func() {
				ui.Box(c).Size(6, 6).Radius(999).Background(stateColor(item.state))
				ui.Text(c, item.label).FontSize(9.5).TextColor(colTertiary)
				ui.Textf(c, "%d", item.count).FontSize(9.5).
					TextColor(colSecondary).FontFeatures("tnum")
			})
			if b.Hovered() {
				b.Background(colHover)
			}
			if b.Clicked() {
				s.activateState(item.state)
				c.Invalidate()
			}
		}
	})
}

func (s *Shell) activateState(state SessionState) bool {
	for _, space := range s.Spaces {
		if normalizedState(space.State) == state {
			s.activate(space.ID)
			return true
		}
	}
	return false
}

func normalizedState(state SessionState) SessionState {
	switch state {
	case SessionBlocked, SessionError, SessionWorking, SessionDone, SessionIdle:
		return state
	default:
		return SessionIdle
	}
}

func statusLight(c *ui.Context, state SessionState) {
	ui.Box(c).Size(7, 7).Radius(999).Background(stateColor(state))
}

func stateColor(state SessionState) ui.Color {
	switch state {
	case SessionWorking:
		return colWarning
	case SessionDone:
		return colSuccess
	case SessionBlocked:
		return colPrime
	case SessionError:
		return colDanger
	default:
		return colTertiary
	}
}

func stateLabel(state SessionState) string {
	switch state {
	case SessionWorking:
		return "Working"
	case SessionDone:
		return "Done"
	case SessionBlocked:
		return "Blocked"
	case SessionError:
		return "Error"
	default:
		return "Idle"
	}
}
