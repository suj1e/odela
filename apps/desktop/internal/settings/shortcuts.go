package settings

import (
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/actions"
	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

func (v *View) shortcuts(c *ui.Context) {
	t := c.Theme()
	ui.Text(c, pageLabel(pageShortcuts)).FontSize(16).Bold()
	ui.Text(c, i18n.T("点击快捷键后按下新的组合，Esc 取消。清除后该操作不再有快捷键。",
		"Click a shortcut and press the new combination; Esc cancels. Clearing leaves the action without one.")).
		FontSize(12).TextColor(t.TextMuted)
	for _, action := range actions.All {
		v.shortcutRow(c, action)
	}
	if len(v.settings.Shortcuts) > 0 {
		reset := ui.Button(c, i18n.T("全部恢复默认", "Restore all defaults")).
			Label(i18n.T("全部恢复默认", "Restore all defaults"))
		if reset.Clicked() {
			v.settings.Shortcuts = nil
			v.recording = ""
			v.noteShortcut(i18n.T("已恢复全部默认快捷键。", "All shortcuts are back to their defaults."), false)
			v.save()
		}
	}
	if v.shortcutNote != "" {
		color := t.TextMuted
		if v.shortcutErr {
			color = t.Danger
		}
		ui.Text(c, v.shortcutNote).FontSize(12).TextColor(color)
	}
}

func (v *View) shortcutRow(c *ui.Context, action actions.Action) {
	t := c.Theme()
	keys := actions.Keys(action, v.settings.Shortcuts)
	_, overridden := v.settings.Shortcuts[action.ID]
	ui.Row(c).FillWidth().Gap(10).AlignItems(ui.Center).Children(func() {
		ui.Column(c).Grow(1).Gap(2).Children(func() {
			ui.Text(c, action.Label()).FontSize(13)
			if action.Keys != "" {
				ui.Text(c, i18n.T("默认：", "Default: ")+actions.Glyphs(action.Keys)).
					FontSize(11).TextColor(t.TextMuted)
			}
		})
		v.shortcutChip(c, action, keys, v.recording == action.ID)
		if overridden {
			restore := ui.Button(c, i18n.T("恢复默认", "Restore default")).FontSize(11).
				Label(i18n.T("恢复默认：", "Restore default: ") + action.Label())
			if restore.Clicked() {
				v.restoreShortcut(action.ID)
				v.noteShortcut(i18n.T("已恢复默认：", "Restored default: ")+action.Label(), false)
				v.save()
			}
		}
		if keys != "" {
			clear := ui.Button(c, i18n.T("清除", "Clear")).FontSize(11).
				Label(i18n.T("清除：", "Clear: ") + action.Label())
			if clear.Clicked() {
				v.setShortcut(action.ID, "")
				v.noteShortcut(i18n.T("已清除：", "Cleared: ")+action.Label(), false)
				v.save()
			}
		}
	})
}

// shortcutChip shows the key combination and starts or ends recording. A
// recording chip stops when the focus leaves it, so what is typed elsewhere,
// as in search, is not taken for a shortcut.
func (v *View) shortcutChip(c *ui.Context, action actions.Action, keys string, recording bool) {
	t := c.Theme()
	chip := ui.ButtonBase(c).Width(150).Height(30).Padding(0, 10).Radius(7).
		AlignItems(ui.Center).Justify(ui.Center).Focusable().
		Label(i18n.T("快捷键：", "Shortcut: ")+action.Label()).
		Border(1, t.Border).Background(t.Surface)
	if recording {
		chip.BorderColor(t.Accent).Background(t.SurfacePressed)
		if v.recording == action.ID && chip.FocusLeft() {
			// A click elsewhere or Tab moved the keyboard away: stop
			// listening instead of binding what is typed there.
			v.recording = ""
			v.shortcutNote = ""
			v.shortcutErr = false
		}
	} else if chip.Hovered() {
		chip.Background(t.SurfaceHover)
	}
	chip.Children(func() {
		label, color := shortcutText(keys), t.Text
		if recording {
			label, color = i18n.T("按下快捷键…", "Press keys…"), t.TextMuted
		}
		ui.Text(c, label).FontSize(11.5).TextColor(color)
	})
	if chip.Clicked() {
		if recording {
			v.recording = ""
			v.shortcutNote = ""
			v.shortcutErr = false
		} else {
			v.recording = action.ID
			v.noteShortcut(i18n.T("正在录制：按下组合键，Esc 取消。",
				"Recording: press a combination, Esc cancels."), false)
		}
		c.Invalidate()
	}
}

// observeShortcutInput takes the next key while a chip records. It observes
// the pane because the settings view has no text field focused then, and it
// sees keys before the window's shortcuts, so a taken combination is
// reported as a duplicate rather than assigned.
func (v *View) observeShortcutInput(ev ui.InputEvent) {
	if v.recording == "" || ev.Kind != ui.InputKeyDown || ev.Repeat {
		return
	}
	if ev.Key == ui.KeyEscape {
		v.recording = ""
		v.shortcutNote = ""
		v.shortcutErr = false
		return
	}
	key := ev.Key
	if key == ui.KeyUnknown {
		key = ev.PhysicalKey
	}
	accel, ok := actions.Accelerator(ev.Mods, key)
	if !ok {
		// A modifier on its own is half of a combination: keep recording.
		if !isModifierCode(ev.Code) {
			v.noteShortcut(i18n.T("这个按键不能用作快捷键。", "That key cannot be a shortcut."), true)
		}
		return
	}
	if ev.Mods&(ui.Cmd|ui.Ctrl|ui.Alt) == 0 {
		v.noteShortcut(i18n.T("请同时按住 ⌘/Ctrl 或 Alt。", "Hold Cmd/Ctrl or Alt as well."), true)
		return
	}
	id := v.recording
	if owner, taken := v.shortcutOwner(id, accel); taken {
		v.recording = ""
		v.noteShortcut(i18n.T("快捷键已被占用：", "Shortcut already in use: ")+
			owner.Label()+"（"+actions.Glyphs(accel)+"）", true)
		return
	}
	v.setShortcut(id, accel)
	v.recording = ""
	if action, found := actions.Find(id); found {
		v.noteShortcut(i18n.T("已更新：", "Updated: ")+action.Label()+"（"+actions.Glyphs(accel)+"）", false)
	}
	v.save()
}

// shortcutOwner reports the other action accel is already bound to. Both
// sides are parsed, so CmdOrCtrl and Ctrl compare as the platform does.
func (v *View) shortcutOwner(id, accel string) (actions.Action, bool) {
	mods, key, ok := actions.Parse(accel)
	if !ok {
		return actions.Action{}, false
	}
	for _, action := range actions.All {
		if action.ID == id {
			continue
		}
		other := actions.Keys(action, v.settings.Shortcuts)
		if other == "" {
			continue
		}
		if m, k, parsed := actions.Parse(other); parsed && m == mods && k == key {
			return action, true
		}
	}
	return actions.Action{}, false
}

func (v *View) setShortcut(id, accel string) {
	if v.settings.Shortcuts == nil {
		v.settings.Shortcuts = map[string]string{}
	}
	v.settings.Shortcuts[id] = accel
}

func (v *View) restoreShortcut(id string) {
	delete(v.settings.Shortcuts, id)
	if len(v.settings.Shortcuts) == 0 {
		v.settings.Shortcuts = nil
	}
}

func (v *View) noteShortcut(note string, failed bool) {
	v.shortcutNote = note
	v.shortcutErr = failed
}

func shortcutText(accel string) string {
	if accel == "" {
		return i18n.T("未设置", "Unset")
	}
	return actions.Glyphs(accel)
}

func isModifierCode(code ui.KeyCode) bool {
	switch code {
	case ui.CodeShiftLeft, ui.CodeShiftRight,
		ui.CodeControlLeft, ui.CodeControlRight,
		ui.CodeAltLeft, ui.CodeAltRight,
		ui.CodeSuperLeft, ui.CodeSuperRight:
		return true
	}
	return false
}
