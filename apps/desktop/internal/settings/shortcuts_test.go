package settings

import (
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/actions"
)

func openShortcuts(t *testing.T, tt *ui.Tester) {
	t.Helper()
	if err := tt.Click("快捷键"); err != nil {
		t.Fatalf("open shortcuts: %v", err)
	}
	tt.Frame()
	if !tt.HasText("打开命令面板") || !tt.HasText("切换侧栏") {
		t.Fatalf("shortcut rows missing: %q", tt.Texts())
	}
}

func TestShortcutsPageRecordsAndPersists(t *testing.T) {
	store := testStore(t)
	v := New(store)
	tt := ui.NewTester(v.View, 900, 700)
	tt.Frame()
	openShortcuts(t, tt)
	if err := tt.Click("快捷键：切换侧栏"); err != nil {
		t.Fatalf("start recording: %v", err)
	}
	tt.Frame()
	if v.recording != "sidebar.toggle" {
		t.Fatalf("recording = %q, want sidebar.toggle", v.recording)
	}
	if !tt.HasText("正在录制") {
		t.Fatalf("recording hint missing: %q", tt.Texts())
	}
	tt.Key(ui.Cmd|ui.Shift, ui.KeyK)
	tt.Frame()
	if v.recording != "" {
		t.Fatalf("still recording %q after a key", v.recording)
	}
	if got := v.Settings().Shortcuts["sidebar.toggle"]; got != "CmdOrCtrl+Shift+K" {
		t.Fatalf("override = %q, want CmdOrCtrl+Shift+K", got)
	}
	loaded, err := store.Load()
	if err != nil {
		t.Fatal(err)
	}
	if got := loaded.Shortcuts["sidebar.toggle"]; got != "CmdOrCtrl+Shift+K" {
		t.Fatalf("saved override = %q, want CmdOrCtrl+Shift+K", got)
	}
	if !tt.HasText("已保存") {
		t.Fatalf("save status missing: %q", tt.Texts())
	}
	if !tt.HasText("恢复默认：切换侧栏") {
		t.Fatalf("restore control missing: %q", tt.Texts())
	}
}

func TestShortcutRecordingEscapeAndModifiers(t *testing.T) {
	v := New(testStore(t))
	tt := ui.NewTester(v.View, 900, 700)
	tt.Frame()
	openShortcuts(t, tt)
	if err := tt.Click("快捷键：打开命令面板"); err != nil {
		t.Fatalf("start recording: %v", err)
	}
	tt.Frame()
	if v.recording != "palette.open" {
		t.Fatalf("recording = %q", v.recording)
	}
	// A modifier on its own is half a combination, not the end of recording.
	tt.CodeDown(ui.Shift, ui.CodeShiftLeft)
	tt.CodeUp(ui.Shift, ui.CodeShiftLeft)
	tt.Frame()
	if v.recording != "palette.open" {
		t.Fatalf("a modifier alone ended recording: %q", v.recording)
	}
	tt.Key(0, ui.KeyEscape)
	tt.Frame()
	if v.recording != "" {
		t.Fatalf("Escape left recording on: %q", v.recording)
	}
	if len(v.Settings().Shortcuts) != 0 {
		t.Fatalf("cancelled recording wrote %+v", v.Settings().Shortcuts)
	}
}

func TestShortcutRecordingStopsWhenFocusLeaves(t *testing.T) {
	v := New(testStore(t))
	tt := ui.NewTester(v.View, 900, 700)
	tt.Frame()
	openShortcuts(t, tt)
	if err := tt.Click("快捷键：打开命令面板"); err != nil {
		t.Fatalf("start recording: %v", err)
	}
	tt.Frame()
	field, ok := tt.AccessByRole(ui.RoleTextField, "设置搜索")
	if !ok {
		t.Fatalf("no search field: %q", tt.Texts())
	}
	tt.ClickAt(field.Bounds.X+field.Bounds.W/2, field.Bounds.Y+field.Bounds.H/2)
	tt.Frame()
	if v.recording != "" {
		t.Fatalf("recording survived the focus moving to the search field: %q", v.recording)
	}
	tt.Type("侧栏")
	tt.Frame()
	if v.search != "侧栏" {
		t.Fatalf("search text = %q, want 侧栏", v.search)
	}
	if !tt.HasText("切换侧栏") {
		t.Fatalf("search did not run: %q", tt.Texts())
	}
	if len(v.Settings().Shortcuts) != 0 {
		t.Fatalf("typing while recording wrote %+v", v.Settings().Shortcuts)
	}
}

func TestShortcutRecordingRejectsDuplicates(t *testing.T) {
	v := New(testStore(t))
	tt := ui.NewTester(v.View, 900, 700)
	tt.Frame()
	openShortcuts(t, tt)
	if err := tt.Click("快捷键：切换侧栏"); err != nil {
		t.Fatalf("start recording: %v", err)
	}
	tt.Frame()
	// CmdOrCtrl+Shift+P already belongs to the command palette.
	tt.Key(ui.Cmd|ui.Shift, ui.KeyP)
	tt.Frame()
	if _, ok := v.Settings().Shortcuts["sidebar.toggle"]; ok {
		t.Fatalf("duplicate binding assigned: %+v", v.Settings().Shortcuts)
	}
	if !tt.HasText("已被占用") || !tt.HasText("打开命令面板") {
		t.Fatalf("duplicate feedback missing: %q", tt.Texts())
	}
}

func TestShortcutClearRestoreAndResetAll(t *testing.T) {
	store := testStore(t)
	v := New(store)
	tt := ui.NewTester(v.View, 900, 700)
	tt.Frame()
	openShortcuts(t, tt)

	if err := tt.Click("快捷键：切换侧栏"); err != nil {
		t.Fatalf("start recording: %v", err)
	}
	tt.Frame()
	tt.Key(ui.Cmd|ui.Alt, ui.KeyK)
	tt.Frame()
	if got := v.Settings().Shortcuts["sidebar.toggle"]; got != "CmdOrCtrl+Alt+K" {
		t.Fatalf("override = %q, want CmdOrCtrl+Alt+K", got)
	}

	if err := tt.Click("清除：切换侧栏"); err != nil {
		t.Fatalf("clear: %v", err)
	}
	tt.Frame()
	if keys, ok := v.Settings().Shortcuts["sidebar.toggle"]; !ok || keys != "" {
		t.Fatalf("cleared override = %q %v, want an empty entry", keys, ok)
	}
	action, _ := actions.Find("sidebar.toggle")
	if got := actions.Keys(action, v.Settings().Shortcuts); got != "" {
		t.Fatalf("cleared shortcut is %q", got)
	}
	if err := tt.Click("恢复默认：切换侧栏"); err != nil {
		t.Fatalf("restore: %v", err)
	}
	tt.Frame()
	if _, ok := v.Settings().Shortcuts["sidebar.toggle"]; ok {
		t.Fatalf("restore kept the override: %+v", v.Settings().Shortcuts)
	}
	if got := actions.Keys(action, v.Settings().Shortcuts); got != "CmdOrCtrl+B" {
		t.Fatalf("restored shortcut = %q", got)
	}

	if err := tt.Click("快捷键：打开命令面板"); err != nil {
		t.Fatalf("start recording: %v", err)
	}
	tt.Frame()
	tt.Key(ui.Cmd|ui.Alt, ui.KeyU)
	tt.Frame()
	if got := v.Settings().Shortcuts["palette.open"]; got != "CmdOrCtrl+Alt+U" {
		t.Fatalf("second override = %q", got)
	}
	if err := tt.Click("全部恢复默认"); err != nil {
		t.Fatalf("reset all: %v", err)
	}
	tt.Frame()
	if len(v.Settings().Shortcuts) != 0 {
		t.Fatalf("reset all left %+v", v.Settings().Shortcuts)
	}
	loaded, err := store.Load()
	if err != nil {
		t.Fatal(err)
	}
	if len(loaded.Shortcuts) != 0 {
		t.Fatalf("saved shortcuts after reset = %+v", loaded.Shortcuts)
	}
}

func TestShortcutRecordingMovesToAnotherChip(t *testing.T) {
	v := New(testStore(t))
	tt := ui.NewTester(v.View, 900, 700)
	tt.Frame()
	openShortcuts(t, tt)
	if err := tt.Click("快捷键：切换侧栏"); err != nil {
		t.Fatalf("start recording sidebar: %v", err)
	}
	tt.Frame()
	// Clicking a chip higher in the list must move recording, not cancel it.
	if err := tt.Click("快捷键：打开命令面板"); err != nil {
		t.Fatalf("record palette: %v", err)
	}
	tt.Frame()
	if v.recording != "palette.open" {
		t.Fatalf("recording = %q, want palette.open", v.recording)
	}
	tt.Key(ui.Cmd|ui.Alt, ui.KeyU)
	tt.Frame()
	if got := v.Settings().Shortcuts["palette.open"]; got != "CmdOrCtrl+Alt+U" {
		t.Fatalf("override = %q", got)
	}
	if _, ok := v.Settings().Shortcuts["sidebar.toggle"]; ok {
		t.Fatalf("the first chip bound a shortcut too: %+v", v.Settings().Shortcuts)
	}
}

func TestShortcutsPageSearchable(t *testing.T) {
	v := New(testStore(t))
	tt := ui.NewTester(v.View, 900, 700)
	tt.Frame()
	v.search = "快捷键"
	tt.Frame()
	if !tt.HasText("搜索结果") || !tt.HasText("打开命令面板") {
		t.Fatalf("shortcut search results missing: %q", tt.Texts())
	}
	if err := tt.Click("打开命令面板"); err != nil {
		t.Fatalf("open shortcut result: %v", err)
	}
	tt.Frame()
	if v.Tab() != pageShortcuts {
		t.Fatalf("tab = %d, want shortcuts", v.Tab())
	}
	if !tt.HasText("Esc 取消") {
		t.Fatalf("shortcuts page not shown: %q", tt.Texts())
	}
}
