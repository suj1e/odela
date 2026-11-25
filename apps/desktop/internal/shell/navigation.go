package shell

// SelectRelative selects the next or previous space and asks the desktop to
// attach it.
func (s *Shell) SelectRelative(delta int) bool {
	if len(s.Spaces) == 0 {
		return false
	}
	index := 0
	for i, space := range s.Spaces {
		if space.ID == s.ActiveSpace {
			index = i
			break
		}
	}
	index = (index + delta) % len(s.Spaces)
	if index < 0 {
		index += len(s.Spaces)
	}
	s.activate(s.Spaces[index].ID)
	return true
}

// JumpToAttention selects the first space that needs the user, then a working
// one, then a finished one.
func (s *Shell) JumpToAttention() bool {
	for _, state := range []SessionState{SessionBlocked, SessionError, SessionWorking, SessionDone} {
		for _, space := range s.Spaces {
			if normalizedState(space.State) == state {
				s.activate(space.ID)
				return true
			}
		}
	}
	return false
}

func (s *Shell) activate(id string) {
	s.SetActiveSpace(id)
	if s.OnSpaceSelect != nil {
		s.OnSpaceSelect(id)
	}
}

// ToggleSidebar collapses or restores the sidebar with its saved width.
func (s *Shell) ToggleSidebar() {
	if s.Collapsed {
		s.expandSidebar()
		return
	}
	s.collapseSidebar()
}
