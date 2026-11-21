package shell

import "github.com/egoist/mygo/ui"

const (
	dockMinWidth = 360
	dockMaxWidth = 640
)

// clampDock keeps the dock between 360 and 640 DIPs of the workspace, as the
// prototype's clamp(360px, 40%, 640px) does.
func (s *Shell) clampDock(c *ui.Context) {
	if s.DockPercent <= 0 {
		s.DockPercent = 40
	}
	w, _ := c.Size()
	side := s.SidebarPercent
	if s.Collapsed {
		side = 58 / maxf(w, 1) * 100
	}
	s.clampDockTo(maxf(w-w*side/100, 1))
}

func (s *Shell) clampDockTo(workspace float32) {
	minPct := dockMinWidth / workspace * 100
	maxPct := dockMaxWidth / workspace * 100
	if maxPct < minPct {
		maxPct = minPct
	}
	s.DockPercent = minf(maxf(s.DockPercent, minPct), maxPct)
}
