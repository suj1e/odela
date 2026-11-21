package settings

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"
)

func testStore(t *testing.T) *Store {
	t.Helper()
	return NewStore(filepath.Join(t.TempDir(), "odela", "settings.json"))
}

func TestDefault(t *testing.T) {
	got := Default()
	want := Settings{
		General: General{Language: LanguageZH},
		Appearance: Appearance{
			Theme:     ThemeSystem,
			Accent:    AccentBlue,
			TextScale: 1,
		},
		Alerts: Alerts{TurnComplete: true, ApprovalNeeded: true, BackgroundFailure: true},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("Default() = %+v, want %+v", got, want)
	}
}

func TestNormalize(t *testing.T) {
	got := Settings{
		General: General{Language: "fr"},
		Appearance: Appearance{
			Theme:     "neon",
			Accent:    "chartreuse",
			TextScale: 12,
		},
		Alerts: Alerts{},
	}
	got.Normalize()
	if got.General.Language != LanguageZH {
		t.Errorf("language = %q", got.General.Language)
	}
	if got.Appearance.Theme != ThemeSystem {
		t.Errorf("theme = %q", got.Appearance.Theme)
	}
	if got.Appearance.Accent != AccentBlue {
		t.Errorf("accent = %q", got.Appearance.Accent)
	}
	if got.Appearance.TextScale != maxTextScale {
		t.Errorf("text scale = %v", got.Appearance.TextScale)
	}
	zero := Settings{}
	zero.Normalize()
	if zero.Appearance.TextScale != 1 {
		t.Errorf("zero text scale = %v", zero.Appearance.TextScale)
	}
	// Explicitly disabled alerts survive normalization.
	if !reflect.DeepEqual(got.Alerts, Alerts{}) {
		t.Errorf("alerts changed: %+v", got.Alerts)
	}
}

func TestStoreRoundTrip(t *testing.T) {
	store := testStore(t)
	want := Settings{
		General: General{Language: LanguageEN},
		Appearance: Appearance{
			Theme:         ThemeDark,
			Accent:        AccentPurple,
			ReducedMotion: true,
			TextScale:     1.25,
		},
		Alerts: Alerts{TurnComplete: true, ApprovalNeeded: false, BackgroundFailure: true},
	}
	if err := store.Save(want); err != nil {
		t.Fatalf("Save: %v", err)
	}
	got, err := store.Load()
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("round trip = %+v, want %+v", got, want)
	}
}

func TestStoreMissingFileUsesDefaults(t *testing.T) {
	store := testStore(t)
	got, err := store.Load()
	if err != nil {
		t.Fatalf("Load missing file: %v", err)
	}
	if !reflect.DeepEqual(got, Default()) {
		t.Fatalf("Load missing file = %+v", got)
	}
}

func TestStoreEmptyDocumentUsesDefaults(t *testing.T) {
	store := testStore(t)
	if err := os.MkdirAll(filepath.Dir(store.Path()), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(store.Path(), []byte("{}\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	got, err := store.Load()
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if !reflect.DeepEqual(got, Default()) {
		t.Fatalf("Load empty document = %+v, want defaults", got)
	}
}

func TestStoreWritesAtomicallyWithOwnerOnlyPermissions(t *testing.T) {
	store := testStore(t)
	if err := store.Save(Default()); err != nil {
		t.Fatalf("Save: %v", err)
	}
	info, err := os.Stat(store.Path())
	if err != nil {
		t.Fatalf("Stat: %v", err)
	}
	if mode := info.Mode().Perm(); mode != 0o600 {
		t.Fatalf("file mode = %o, want 600", mode)
	}
	dirInfo, err := os.Stat(filepath.Dir(store.Path()))
	if err != nil {
		t.Fatal(err)
	}
	if mode := dirInfo.Mode().Perm(); mode != 0o700 {
		t.Fatalf("dir mode = %o, want 700", mode)
	}
	entries, err := os.ReadDir(filepath.Dir(store.Path()))
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		if entry.Name() != "settings.json" {
			t.Errorf("left file behind: %q", entry.Name())
		}
	}
}

func TestStoreOverwriteTightensPermissions(t *testing.T) {
	store := testStore(t)
	if err := os.MkdirAll(filepath.Dir(store.Path()), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(store.Path(), []byte(`{"general":{"language":"en"}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Chmod(store.Path(), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := store.Save(Default()); err != nil {
		t.Fatalf("Save: %v", err)
	}
	info, err := os.Stat(store.Path())
	if err != nil {
		t.Fatal(err)
	}
	if mode := info.Mode().Perm(); mode != 0o600 {
		t.Fatalf("mode after overwrite = %o, want 600", mode)
	}
}

func TestStoreCorruptFileFailsWithoutReplacingIt(t *testing.T) {
	store := testStore(t)
	if err := os.MkdirAll(filepath.Dir(store.Path()), 0o700); err != nil {
		t.Fatal(err)
	}
	bad := []byte("{not json")
	if err := os.WriteFile(store.Path(), bad, 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Load(); err == nil {
		t.Fatal("Load of corrupt file returned no error")
	}
	onDisk, err := os.ReadFile(store.Path())
	if err != nil {
		t.Fatal(err)
	}
	if string(onDisk) != string(bad) {
		t.Fatalf("Load altered corrupt file: %q", onDisk)
	}
	if err := store.Save(Default()); err != nil {
		t.Fatalf("Save after corrupt file: %v", err)
	}
	if _, err := store.Load(); err != nil {
		t.Fatalf("Load after Save: %v", err)
	}
}

func TestStoreFailedRenameCleansUpTempFile(t *testing.T) {
	store := testStore(t)
	if err := os.MkdirAll(store.Path(), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := store.Save(Default()); err == nil {
		t.Fatal("Save over a directory returned no error")
	}
	entries, err := os.ReadDir(filepath.Dir(store.Path()))
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 1 || entries[0].Name() != "settings.json" {
		t.Fatalf("temporary file left behind: %v", entries)
	}
}

func TestNoUpdatesEntry(t *testing.T) {
	data, err := json.Marshal(Default())
	if err != nil {
		t.Fatal(err)
	}
	var doc map[string]json.RawMessage
	if err := json.Unmarshal(data, &doc); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"general", "appearance", "alerts"} {
		if _, ok := doc[key]; !ok {
			t.Errorf("missing %q section", key)
		}
	}
	if len(doc) != 3 {
		t.Errorf("top-level keys = %v, want only general, appearance, alerts", keys(doc))
	}
	if strings.Contains(strings.ToLower(string(data)), "update") {
		t.Errorf("settings document mentions updates: %s", data)
	}
}

func keys(m map[string]json.RawMessage) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	return out
}

func TestViewShowsDefaultsAndSwitchesTabs(t *testing.T) {
	v := New(testStore(t))
	tt := ui.NewTester(v.View, 900, 700)
	if !tt.HasText("设置") || !tt.HasText("语言") {
		t.Fatalf("default tab texts = %q", tt.Texts())
	}
	if err := tt.Click("外观"); err != nil {
		t.Fatalf("click 外观: %v", err)
	}
	tt.Frame()
	for _, want := range []string{"主题", "强调色", "减少动效", "文本缩放"} {
		if !tt.HasText(want) {
			t.Fatalf("appearance tab missing %q in %q", want, tt.Texts())
		}
	}
	if err := tt.Click("提醒"); err != nil {
		t.Fatalf("click 提醒: %v", err)
	}
	tt.Frame()
	for _, want := range []string{"回合完成", "需要审批", "后台失败"} {
		if !tt.HasText(want) {
			t.Fatalf("alerts tab missing %q in %q", want, tt.Texts())
		}
	}
}

func TestViewLanguageChangeSavesImmediately(t *testing.T) {
	store := testStore(t)
	v := New(store)
	tt := ui.NewTester(v.View, 900, 700)
	if err := tt.Click("English"); err != nil {
		t.Fatalf("click English: %v", err)
	}
	tt.Frame()
	if !tt.HasText("已保存") {
		t.Fatalf("status missing in %q", tt.Texts())
	}
	got, err := store.Load()
	if err != nil {
		t.Fatal(err)
	}
	if got.General.Language != LanguageEN {
		t.Fatalf("language = %q, want en", got.General.Language)
	}
	if v.Settings().General.Language != LanguageEN {
		t.Fatalf("view language = %q", v.Settings().General.Language)
	}
}

func TestViewThemeChangeSavesImmediately(t *testing.T) {
	store := testStore(t)
	v := New(store)
	tt := ui.NewTester(v.View, 900, 700)
	if err := tt.Click("外观"); err != nil {
		t.Fatalf("click 外观: %v", err)
	}
	tt.Frame()
	if err := tt.Click("深色"); err != nil {
		t.Fatalf("click 深色: %v", err)
	}
	tt.Frame()
	got, err := store.Load()
	if err != nil {
		t.Fatal(err)
	}
	if got.Appearance.Theme != ThemeDark {
		t.Fatalf("theme = %q, want dark", got.Appearance.Theme)
	}
}

func TestViewAlertSwitchSavesImmediately(t *testing.T) {
	store := testStore(t)
	v := New(store)
	tt := ui.NewTester(v.View, 900, 700)
	if err := tt.Click("提醒"); err != nil {
		t.Fatalf("click 提醒: %v", err)
	}
	tt.Frame()
	if err := tt.Click("回合完成通知"); err != nil {
		t.Fatalf("click 回合完成通知: %v", err)
	}
	tt.Frame()
	got, err := store.Load()
	if err != nil {
		t.Fatal(err)
	}
	if got.Alerts.TurnComplete {
		t.Fatal("turn complete alert still on")
	}
	if !got.Alerts.ApprovalNeeded || !got.Alerts.BackgroundFailure {
		t.Fatalf("other alerts changed: %+v", got.Alerts)
	}
}

func TestViewTextScaleAndReducedMotionSave(t *testing.T) {
	store := testStore(t)
	v := New(store)
	tt := ui.NewTester(v.View, 900, 700)
	if err := tt.Click("外观"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if err := tt.Click("减少动效开关"); err != nil {
		t.Fatalf("click reduced motion: %v", err)
	}
	tt.Frame()
	got, err := store.Load()
	if err != nil {
		t.Fatal(err)
	}
	if !got.Appearance.ReducedMotion {
		t.Fatal("reduced motion not persisted")
	}
	if err := tt.Click("文本缩放滑块"); err != nil {
		t.Fatalf("click text scale: %v", err)
	}
	tt.Frame()
	got, err = store.Load()
	if err != nil {
		t.Fatal(err)
	}
	if got.Appearance.TextScale <= 1 || got.Appearance.TextScale > maxTextScale {
		t.Fatalf("text scale = %v after clicking the middle of the slider", got.Appearance.TextScale)
	}
	if !tt.HasText("已保存") {
		t.Fatalf("save status missing: %q", tt.Texts())
	}
}

func TestViewAccentSelectionSaves(t *testing.T) {
	store := testStore(t)
	v := New(store)
	tt := ui.NewTester(v.View, 900, 700)
	if err := tt.Click("外观"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if err := tt.Click("强调色选择"); err != nil {
		t.Fatalf("open accent select: %v", err)
	}
	tt.Frame()
	if err := tt.Click("紫色"); err != nil {
		t.Fatalf("choose purple: %v", err)
	}
	tt.Frame()
	got, err := store.Load()
	if err != nil {
		t.Fatal(err)
	}
	if got.Appearance.Accent != AccentPurple {
		t.Fatalf("accent = %q, want purple", got.Appearance.Accent)
	}
}

func TestViewAccessibleLabels(t *testing.T) {
	v := New(testStore(t))
	tt := ui.NewTester(v.View, 900, 700)
	for _, label := range []string{"设置分栏", "语言选择"} {
		if _, ok := tt.Find(label); !ok {
			t.Errorf("accessible label %q not found; texts = %q", label, tt.Texts())
		}
	}
	if err := tt.Click("外观"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	for _, label := range []string{"主题选择", "强调色选择", "减少动效开关", "文本缩放滑块"} {
		if _, ok := tt.Find(label); !ok {
			t.Errorf("accessible label %q not found; texts = %q", label, tt.Texts())
		}
	}
}

func TestViewWithoutStoreKeepsDefaults(t *testing.T) {
	v := New(nil)
	tt := ui.NewTester(v.View, 900, 700)
	if !tt.HasText("未配置设置存储") {
		t.Fatalf("missing warning in %q", tt.Texts())
	}
	if !reflect.DeepEqual(v.Settings(), Default()) {
		t.Fatalf("settings = %+v", v.Settings())
	}
}

func TestScaleLabel(t *testing.T) {
	cases := map[float64]string{0.8: "80%", 1: "100%", 1.256: "126%", 1.6: "160%"}
	for in, want := range cases {
		if got := scaleLabel(in); got != want {
			t.Errorf("scaleLabel(%v) = %q, want %q", in, got, want)
		}
	}
}

func TestDefaultPath(t *testing.T) {
	path, err := DefaultPath()
	if err != nil {
		t.Fatalf("DefaultPath: %v", err)
	}
	if !strings.HasSuffix(path, filepath.Join("odela", "settings.json")) {
		t.Fatalf("path = %q", path)
	}
}
