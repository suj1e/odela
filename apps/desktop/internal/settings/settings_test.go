package settings

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"
	"testing"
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
			Theme:         ThemeSystem,
			Accent:        AccentBlue,
			TextScale:     1,
			WorkingEffect: WorkingEffectPaperPlane,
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
			Theme:         "neon",
			Accent:        "chartreuse",
			TextScale:     12,
			WorkingEffect: "sparkles",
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
	if got.Appearance.WorkingEffect != WorkingEffectPaperPlane {
		t.Errorf("working effect = %q", got.Appearance.WorkingEffect)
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

func TestNormalizeShortcuts(t *testing.T) {
	got := Settings{Shortcuts: map[string]string{
		"":               "CmdOrCtrl+Q",
		"sidebar.toggle": " CmdOrCtrl+B ",
		"palette.open":   "",
	}}
	got.Normalize()
	if _, ok := got.Shortcuts[""]; ok {
		t.Fatalf("blank action id kept: %+v", got.Shortcuts)
	}
	if keys := got.Shortcuts["sidebar.toggle"]; keys != "CmdOrCtrl+B" {
		t.Fatalf("accelerator = %q, want it trimmed", keys)
	}
	// An empty value clears a shortcut: normalization must keep it.
	if keys, ok := got.Shortcuts["palette.open"]; !ok || keys != "" {
		t.Fatalf("cleared shortcut = %q %v", keys, ok)
	}
}

func TestStoreOmitsEmptyShortcuts(t *testing.T) {
	store := testStore(t)
	if err := store.Save(Default()); err != nil {
		t.Fatalf("Save: %v", err)
	}
	data, err := os.ReadFile(store.Path())
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(data), "shortcuts") {
		t.Fatalf("saved file carries an empty shortcuts map: %s", data)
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
			WorkingEffect: WorkingEffectPaperPlane,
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
	if runtime.GOOS != "windows" {
		if mode := info.Mode().Perm(); mode != 0o600 {
			t.Fatalf("file mode = %o, want 600", mode)
		}
	}
	dirInfo, err := os.Stat(filepath.Dir(store.Path()))
	if err != nil {
		t.Fatal(err)
	}
	if runtime.GOOS != "windows" {
		if mode := dirInfo.Mode().Perm(); mode != 0o700 {
			t.Fatalf("dir mode = %o, want 700", mode)
		}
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
	if runtime.GOOS != "windows" {
		if mode := info.Mode().Perm(); mode != 0o600 {
			t.Fatalf("mode after overwrite = %o, want 600", mode)
		}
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

func TestStoreOldDocumentDefaultsWorkingEffectToPaperPlane(t *testing.T) {
	store := testStore(t)
	if err := os.MkdirAll(filepath.Dir(store.Path()), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(store.Path(), []byte(`{"appearance":{"theme":"dark"}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	got, err := store.Load()
	if err != nil {
		t.Fatal(err)
	}
	if got.Appearance.WorkingEffect != WorkingEffectPaperPlane {
		t.Fatalf("old working effect = %q, want paper plane", got.Appearance.WorkingEffect)
	}
}
