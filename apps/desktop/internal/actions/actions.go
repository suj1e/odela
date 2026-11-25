// Package actions names the desktop actions shared by the command palette,
// menus, shortcuts and the control surface.
package actions

import (
	"runtime"
	"strings"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

// Action is one user-visible operation.
type Action struct {
	ID      string
	Title   string
	TitleEN string
	Keys    string // CmdOrCtrl+Shift+P; empty means none
}

// Label returns the action's title in the current language.
func (a Action) Label() string { return i18n.T(a.Title, a.TitleEN) }

// All is the action registry. Keep IDs stable: shortcuts, the palette and the
// CLI can all refer to them.
var All = []Action{
	{ID: "palette.open", Title: "打开命令面板", TitleEN: "Open Command Palette", Keys: "CmdOrCtrl+Shift+P"},
	{ID: "settings.open", Title: "打开设置", TitleEN: "Open Settings", Keys: "CmdOrCtrl+,"},
	{ID: "session.attention", Title: "跳到需要你的会话", TitleEN: "Jump to Session Needing You", Keys: "CmdOrCtrl+J"},
	{ID: "session.next", Title: "下一个会话", TitleEN: "Next Session", Keys: "CmdOrCtrl+Shift+]"},
	{ID: "session.previous", Title: "上一个会话", TitleEN: "Previous Session", Keys: "CmdOrCtrl+Shift+["},
	{ID: "sidebar.toggle", Title: "切换侧栏", TitleEN: "Toggle Sidebar", Keys: "CmdOrCtrl+B"},
	{ID: "space.add", Title: "添加空间", TitleEN: "Add Space"},
	{ID: "pane.files", Title: "打开文件面板", TitleEN: "Open Files", Keys: "CmdOrCtrl+Shift+E"},
	{ID: "pane.browser", Title: "打开浏览器", TitleEN: "Open Browser", Keys: "CmdOrCtrl+Shift+B"},
	{ID: "pane.terminal", Title: "打开终端", TitleEN: "Open Terminal", Keys: "CmdOrCtrl+Shift+`"},
	{ID: "pane.subagents", Title: "打开子代理", TitleEN: "Open Subagents"},
}

// Find returns an action by ID.
func Find(id string) (Action, bool) {
	for _, action := range All {
		if action.ID == id {
			return action, true
		}
	}
	return Action{}, false
}

// Keys returns the action's accelerator, preferring a user override.
func Keys(action Action, overrides map[string]string) string {
	if keys, ok := overrides[action.ID]; ok {
		return keys
	}
	return action.Keys
}

// Glyphs writes an accelerator as the platform's menus show it.
func Glyphs(accel string) string {
	if accel == "" {
		return ""
	}
	parts := strings.Split(accel, "+")
	key := parts[len(parts)-1]
	if key == "" && len(parts) > 1 {
		key = "+"
	}
	if runtime.GOOS != "darwin" {
		words := make([]string, 0, len(parts))
		for i, part := range parts {
			if i == len(parts)-1 {
				if strings.EqualFold(part, "comma") {
					part = ","
				}
				words = append(words, strings.ToUpper(part))
				continue
			}
			switch strings.ToLower(part) {
			case "cmdorctrl", "commandorcontrol", "cmd", "command", "super", "meta", "ctrl", "control":
				words = append(words, "Ctrl")
			case "alt", "option":
				words = append(words, "Alt")
			case "shift":
				words = append(words, "Shift")
			}
		}
		return strings.Join(words, "+")
	}
	var ctrl, alt, shift, cmd bool
	for _, mod := range parts[:len(parts)-1] {
		switch strings.ToLower(mod) {
		case "cmdorctrl", "commandorcontrol", "cmd", "command", "super", "meta":
			cmd = true
		case "ctrl", "control":
			ctrl = true
		case "alt", "option":
			alt = true
		case "shift":
			shift = true
		}
	}
	var b strings.Builder
	if ctrl {
		b.WriteString("⌃")
	}
	if alt {
		b.WriteString("⌥")
	}
	if shift {
		b.WriteString("⇧")
	}
	if cmd {
		b.WriteString("⌘")
	}
	names := map[string]string{
		"enter": "↩", "return": "↩", "tab": "⇥", "space": "Space",
		"backspace": "⌫", "delete": "⌦", "escape": "⎋", "esc": "⎋",
		"up": "↑", "down": "↓", "left": "←", "right": "→",
		"home": "↖", "end": "↘", "pageup": "⇞", "pagedown": "⇟",
		"plus": "+", "comma": ",",
	}
	if glyph, ok := names[strings.ToLower(key)]; ok {
		b.WriteString(glyph)
	} else {
		b.WriteString(strings.ToUpper(key))
	}
	return b.String()
}
