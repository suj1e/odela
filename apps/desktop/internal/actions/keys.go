package actions

import (
	"strings"

	"github.com/egoist/mygo/ui"
)

// Parse converts an action accelerator such as CmdOrCtrl+Shift+P into the
// MyGo shortcut pair.
func Parse(accel string) (ui.Modifiers, ui.Key, bool) {
	if strings.TrimSpace(accel) == "" {
		return 0, 0, false
	}
	parts := strings.Split(accel, "+")
	key, ok := keyNode(parts[len(parts)-1])
	if !ok {
		return 0, 0, false
	}
	var mods ui.Modifiers
	for _, part := range parts[:len(parts)-1] {
		switch strings.ToLower(part) {
		case "cmdorctrl", "commandorcontrol", "cmd", "command", "super", "meta":
			mods |= ui.Cmd
		case "ctrl", "control":
			mods |= ui.Ctrl
		case "alt", "option":
			mods |= ui.Alt
		case "shift":
			mods |= ui.Shift
		default:
			return 0, 0, false
		}
	}
	return mods, key, true
}

// keyNodes names the keys an accelerator may hold.
var keyNodes = map[string]ui.Key{
	"a": ui.KeyA, "b": ui.KeyB, "c": ui.KeyC, "d": ui.KeyD, "e": ui.KeyE,
	"f": ui.KeyF, "g": ui.KeyG, "h": ui.KeyH, "i": ui.KeyI, "j": ui.KeyJ,
	"k": ui.KeyK, "l": ui.KeyL, "m": ui.KeyM, "n": ui.KeyN, "o": ui.KeyO,
	"p": ui.KeyP, "q": ui.KeyQ, "r": ui.KeyR, "s": ui.KeyS, "t": ui.KeyT,
	"u": ui.KeyU, "v": ui.KeyV, "w": ui.KeyW, "x": ui.KeyX, "y": ui.KeyY,
	"z": ui.KeyZ,
	"0": ui.Key0, "1": ui.Key1, "2": ui.Key2, "3": ui.Key3, "4": ui.Key4,
	"5": ui.Key5, "6": ui.Key6, "7": ui.Key7, "8": ui.Key8, "9": ui.Key9,
	",": ui.KeyComma, ".": ui.KeyPeriod, "=": ui.KeyEqual, "-": ui.KeyMinus,
	"/": ui.KeySlash, "[": ui.KeyBracketLeft, "]": ui.KeyBracketRight,
	"`": ui.KeyBackquote, "space": ui.KeySpace,
}

// keyNames is keyNodes the other way, for writing an accelerator.
var keyNames = func() map[ui.Key]string {
	names := make(map[ui.Key]string, len(keyNodes))
	for name, key := range keyNodes {
		names[key] = name
	}
	return names
}()

func keyNode(name string) (ui.Key, bool) {
	key, ok := keyNodes[strings.ToLower(strings.TrimSpace(name))]
	return key, ok
}

// Accelerator writes mods and key as the registry's accelerator syntax, the
// one Parse reads: CmdOrCtrl is the platform's shortcut modifier, then Ctrl,
// Alt and Shift in that order. It reports false for a key without a name in
// an accelerator, such as an arrow or a function key, and for a modifier
// Parse cannot write, as Super on Windows.
func Accelerator(mods ui.Modifiers, key ui.Key) (string, bool) {
	name, ok := keyNames[key]
	if !ok {
		return "", false
	}
	if mods&^(ui.Cmd|ui.Ctrl|ui.Alt|ui.Shift) != 0 {
		return "", false
	}
	// Cmd is Ctrl on Windows and Linux, so take the primary modifier out
	// before reading the explicit ones; it is Super on macOS.
	others := mods &^ ui.Cmd
	parts := make([]string, 0, 4)
	if mods&ui.Cmd != 0 {
		parts = append(parts, "CmdOrCtrl")
	}
	if others&ui.Ctrl != 0 {
		parts = append(parts, "Ctrl")
	}
	if others&ui.Alt != 0 {
		parts = append(parts, "Alt")
	}
	if others&ui.Shift != 0 {
		parts = append(parts, "Shift")
	}
	if len(name) == 1 {
		name = strings.ToUpper(name)
	}
	parts = append(parts, name)
	return strings.Join(parts, "+"), true
}
