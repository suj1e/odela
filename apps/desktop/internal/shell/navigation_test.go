package shell

import "testing"

func TestAttentionAndSessionNavigation(t *testing.T) {
	s := New(nil)
	s.SetSpaces([]Space{
		{ID: "idle", Name: "idle", SessionID: "1", State: SessionIdle},
		{ID: "work", Name: "work", SessionID: "2", State: SessionWorking},
		{ID: "wait", Name: "wait", SessionID: "3", State: SessionBlocked},
	}, "idle")
	var selected string
	s.OnSpaceSelect = func(id string) { selected = id }

	if !s.JumpToAttention() || selected != "wait" {
		t.Fatalf("attention selected %q, want wait", selected)
	}
	if !s.SelectRelative(1) || selected != "idle" {
		t.Fatalf("next selected %q, want idle", selected)
	}
	if !s.SelectRelative(-1) || selected != "wait" {
		t.Fatalf("previous selected %q, want wait", selected)
	}
	if s.Collapsed {
		t.Fatal("sidebar started collapsed")
	}
	s.ToggleSidebar()
	if !s.Collapsed {
		t.Fatal("sidebar did not collapse")
	}
	s.ToggleSidebar()
	if s.Collapsed {
		t.Fatal("sidebar did not expand")
	}
}
