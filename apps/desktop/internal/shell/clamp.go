package shell

import "github.com/egoist/mygo/ui"

const (
	dockMinWidth     = 360
	dockMaxWorkspace = 70 // percent
)

// clampDock keeps the right panel between 360 DIPs and 70% of the workspace,
// matching the panel's wider reading and editing surface.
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
	maxPct := float32(dockMaxWorkspace)
	if maxPct < minPct {
		maxPct = minPct
	}
	s.DockPercent = minf(maxf(s.DockPercent, minPct), maxPct)
}
