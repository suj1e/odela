package actions

import (
	"testing"

	"github.com/egoist/mygo/ui"
)

func TestRegistryHasUniqueIDs(t *testing.T) {
	seen := map[string]bool{}
	for _, action := range All {
		if action.ID == "" || action.Label() == "" {
			t.Fatalf("invalid action: %+v", action)
		}
		if seen[action.ID] {
			t.Fatalf("duplicate action %q", action.ID)
		}
		seen[action.ID] = true
		if action.Keys == "" {
			continue
		}
		if _, _, ok := Parse(action.Keys); !ok {
			t.Fatalf("unparsable shortcut for %s: %q", action.ID, action.Keys)
		}
	}
}

func TestParseShortcut(t *testing.T) {
	mods, key, ok := Parse("CmdOrCtrl+Shift+P")
	if !ok || key != ui.KeyP || mods&ui.Cmd == 0 || mods&ui.Shift == 0 {
		t.Fatalf("parsed = %v %v %v", mods, key, ok)
	}
	if _, _, ok := Parse("CmdOrCtrl+NotAKey"); ok {
		t.Fatal("parsed an invalid key")
	}
	if _, _, ok := Parse(""); ok {
		t.Fatal("parsed an empty shortcut")
	}
}

func TestGlyphs(t *testing.T) {
	if got := Glyphs("CmdOrCtrl+Shift+P"); got == "" || got == "CmdOrCtrl+Shift+P" {
		t.Fatalf("glyphs = %q", got)
	}
	if got := Glyphs(""); got != "" {
		t.Fatalf("empty glyphs = %q", got)
	}
}

func TestAcceleratorRoundTripsDefaults(t *testing.T) {
	for _, action := range All {
		if action.Keys == "" {
			continue
		}
		mods, key, ok := Parse(action.Keys)
		if !ok {
			t.Fatalf("%s: cannot parse %q", action.ID, action.Keys)
		}
		accel, ok := Accelerator(mods, key)
		if !ok {
			t.Fatalf("%s: cannot write %q back", action.ID, action.Keys)
		}
		gotMods, gotKey, ok := Parse(accel)
		if !ok || gotMods != mods || gotKey != key {
			t.Fatalf("%s: %q round-tripped to %q (%v %v %v)", action.ID, action.Keys, accel, gotMods, gotKey, ok)
		}
	}
}

func TestAcceleratorRejectsUnnamedKeys(t *testing.T) {
	if got, ok := Accelerator(ui.Cmd|ui.Shift, ui.KeyK); !ok || got != "CmdOrCtrl+Shift+K" {
		t.Fatalf("accelerator = %q %v", got, ok)
	}
	if _, ok := Accelerator(ui.Cmd, ui.KeyUnknown); ok {
		t.Fatal("wrote an accelerator for an unknown key")
	}
	if _, ok := Accelerator(ui.Cmd, ui.KeyF5); ok {
		t.Fatal("wrote an accelerator for a function key")
	}
}
