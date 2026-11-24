package shell

// sideOf returns where a tab is docked; unplaced panes default to the right.
func (s *Shell) sideOf(id string) panelSide {
	if side, ok := s.panelOf[id]; ok {
		return side
	}
	return panelRight
}

// SetVisible shows or hides a pane, clearing a maximized panel tab that
// hides. Opening a pane also makes it the active tab on its side.
func (s *Shell) SetVisible(id string, visible bool) bool {
	if !s.Registry.SetVisible(id, visible) {
		return false
	}
	side := s.sideOf(id)
	if !visible {
		if s.Maximized == id {
			s.Maximized = ""
		}
		state := &s.panels[side]
		if state.active == id {
			state.active = s.firstPanelTabOn(side)
		}
		if len(s.panelTabsOn(side)) == 0 {
			state.open = false
		}
		return true
	}
	if id != "chat" {
		state := &s.panels[side]
		state.open = true
		state.active = id
	}
	return true
}

// HidePane hides a pane without unregistering it. Closing a tab is a hide, so
// the pane keeps its state and can be opened again. When the hidden pane had
// the focus, chat takes it, as the canvas is always there.
func (s *Shell) HidePane(id string) bool {
	wasFocused := s.Registry.FocusedID() == id
	if !s.SetVisible(id, false) {
		return false
	}
	if wasFocused {
		s.Focus("chat")
	}
	return true
}

// Focus moves focus to a pane and makes it the active tab on its side.
func (s *Shell) Focus(id string) bool {
	if !s.Registry.Focus(id) {
		return false
	}
	if id != "chat" {
		side := s.sideOf(id)
		state := &s.panels[side]
		state.open = true
		state.active = id
	}
	return true
}

// OpenPanelTab shows a pane in the right panel and activates it.
func (s *Shell) OpenPanelTab(id string) bool {
	return s.OpenPanelTabAt(id, panelRight)
}

// OpenPanelTabAt opens a pane on the requested side. Adding from a strip keeps
// the new surface beside the tabs that asked for it.
func (s *Shell) OpenPanelTabAt(id string, side panelSide) bool {
	s.panelOf[id] = side
	if !s.SetVisible(id, true) {
		return false
	}
	state := &s.panels[side]
	state.open = true
	state.active = id
	s.Focus(id)
	return true
}

// ClosePanelTab hides a tab, activates the next visible tab on the same side,
// and closes that panel when no tabs remain. It never unregisters the pane.
func (s *Shell) ClosePanelTab(id string) bool {
	side := s.sideOf(id)
	if !s.HidePane(id) {
		return false
	}
	next := s.firstPanelTabOn(side)
	s.panels[side].active = next
	if next != "" {
		s.Focus(next)
	}
	return true
}

// MovePanelTab moves a tab to another dock side.
func (s *Shell) MovePanelTab(id string, side panelSide) bool {
	if !s.Registry.IsVisible(id) {
		return false
	}
	old := s.sideOf(id)
	if old == side {
		return true
	}
	s.panelOf[id] = side
	if s.Maximized == id {
		s.Maximized = ""
	}
	if s.panels[old].active == id {
		s.panels[old].active = s.firstPanelTabOn(old)
	}
	if len(s.panelTabsOn(old)) == 0 {
		s.panels[old].open = false
	}
	state := &s.panels[side]
	state.open = true
	state.active = id
	s.Focus(id)
	return true
}

// TogglePanel opens or closes the right panel without changing its tabs.
func (s *Shell) TogglePanel() {
	side := panelRight
	state := &s.panels[side]
	state.open = !state.open
	if state.open {
		if state.active == "" || !s.Registry.IsVisible(state.active) {
			state.active = s.firstPanelTabOn(side)
		}
		if state.active != "" {
			s.Focus(state.active)
		}
		return
	}
	s.Maximized = ""
}
