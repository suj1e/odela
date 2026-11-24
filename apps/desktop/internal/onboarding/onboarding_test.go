package onboarding

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"
)

func testStore(t *testing.T) *Store {
	t.Helper()
	return NewStore(filepath.Join(t.TempDir(), "odela", "onboarding.json"))
}

func TestFirstRunNeedsOnboarding(t *testing.T) {
	store := testStore(t)
	show, err := store.ShouldShow()
	if err != nil {
		t.Fatalf("ShouldShow: %v", err)
	}
	if !show {
		t.Fatal("first run does not show onboarding")
	}
}

func TestStateRoundTrip(t *testing.T) {
	store := testStore(t)
	st := Default()
	st.Completed = true
	st.CompletedAt = st.CompletedAt.UTC()
	if err := store.Save(st); err != nil {
		t.Fatalf("Save: %v", err)
	}
	got, err := store.Load()
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if !got.Completed {
		t.Fatal("completed state did not round trip")
	}
	if got.Version != Version {
		t.Fatalf("version = %d, want %d", got.Version, Version)
	}
	show, err := store.ShouldShow()
	if err != nil {
		t.Fatal(err)
	}
	if show {
		t.Fatal("completed state still shows onboarding")
	}
}

func TestStorePermissionsAndCleanUp(t *testing.T) {
	store := testStore(t)
	if err := store.Save(Default()); err != nil {
		t.Fatalf("Save: %v", err)
	}
	info, err := os.Stat(store.Path())
	if err != nil {
		t.Fatal(err)
	}
	if runtime.GOOS != "windows" {
		if mode := info.Mode().Perm(); mode != 0o600 {
			t.Fatalf("file mode = %o, want 600", mode)
		}
	}
	entries, err := os.ReadDir(filepath.Dir(store.Path()))
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range entries {
		if entry.Name() != "onboarding.json" {
			t.Errorf("left file behind: %q", entry.Name())
		}
	}
}

func TestStoreCorruptFileFails(t *testing.T) {
	store := testStore(t)
	if err := os.MkdirAll(filepath.Dir(store.Path()), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(store.Path(), []byte("nope"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := store.Load(); err == nil {
		t.Fatal("Load of corrupt file returned no error")
	}
	if _, err := store.ShouldShow(); err == nil {
		t.Fatal("ShouldShow of corrupt file returned no error")
	}
}

func TestFlowWalksThroughAndFinishes(t *testing.T) {
	store := testStore(t)
	f := NewFlow(store)
	tt := ui.NewTester(f.View, 900, 600)
	if !tt.HasText("本地优先") {
		t.Fatalf("first step missing: %q", tt.Texts())
	}
	if tt.HasText("会话由 core 持久化") {
		t.Fatal("later step visible on first page")
	}
	if err := tt.Click("下一步"); err != nil {
		t.Fatalf("next: %v", err)
	}
	tt.Frame()
	if !tt.HasText("会话由 core 持久化") {
		t.Fatalf("second step missing: %q", tt.Texts())
	}
	if err := tt.Click("下一步"); err != nil {
		t.Fatalf("next: %v", err)
	}
	tt.Frame()
	if !tt.HasText("OMP 与 Pi") || !tt.HasText("开始使用") {
		t.Fatalf("third step missing finish button: %q", tt.Texts())
	}
	if err := tt.Click("开始使用"); err != nil {
		t.Fatalf("finish: %v", err)
	}
	tt.Frame()
	if !f.Done() {
		t.Fatal("flow not done after finish")
	}
	if !tt.HasText("引导已完成") {
		t.Fatalf("completion view missing: %q", tt.Texts())
	}
	st, err := store.Load()
	if err != nil {
		t.Fatal(err)
	}
	if !st.Completed || st.CompletedAt.IsZero() {
		t.Fatalf("persisted state = %+v", st)
	}
	show, err := store.ShouldShow()
	if err != nil {
		t.Fatal(err)
	}
	if show {
		t.Fatal("onboarding still shown after finish")
	}
}

func TestFlowBackAndSkip(t *testing.T) {
	store := testStore(t)
	f := NewFlow(store)
	tt := ui.NewTester(f.View, 900, 600)
	if err := tt.Click("下一步"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if err := tt.Click("上一步"); err != nil {
		t.Fatalf("back: %v", err)
	}
	tt.Frame()
	if !tt.HasText("本地优先") || f.Step() != 0 {
		t.Fatalf("back did not return to the first step: %q", tt.Texts())
	}
	if err := tt.Click("跳过引导"); err != nil {
		t.Fatalf("skip: %v", err)
	}
	tt.Frame()
	if !f.Done() {
		t.Fatal("skip did not complete the flow")
	}
	show, err := store.ShouldShow()
	if err != nil {
		t.Fatal(err)
	}
	if show {
		t.Fatal("skip did not persist completion")
	}
}

func TestFlowAlreadyCompleted(t *testing.T) {
	store := testStore(t)
	st := Default()
	st.Completed = true
	if err := store.Save(st); err != nil {
		t.Fatal(err)
	}
	f := NewFlow(store)
	tt := ui.NewTester(f.View, 900, 600)
	if !f.Done() {
		t.Fatal("flow ignores persisted completion")
	}
	if !tt.HasText("引导已完成") {
		t.Fatalf("summary missing: %q", tt.Texts())
	}
}

func TestFlowReportsStorageFailure(t *testing.T) {
	dir := t.TempDir()
	blocked := filepath.Join(dir, "blocked")
	if err := os.MkdirAll(filepath.Join(blocked, "onboarding.json"), 0o700); err != nil {
		t.Fatal(err)
	}
	f := NewFlow(NewStore(filepath.Join(blocked, "onboarding.json")))
	tt := ui.NewTester(f.View, 900, 600)
	if !tt.HasText("读取引导状态失败") {
		t.Fatalf("read error not shown: %q", tt.Texts())
	}
	if err := tt.Click("跳过引导"); err != nil {
		t.Fatalf("skip: %v", err)
	}
	tt.Frame()
	if f.Done() {
		t.Fatal("flow claims completion after a failed write")
	}
	if !tt.HasText("保存引导状态失败") {
		t.Fatalf("write error not shown: %q", tt.Texts())
	}
}

func TestFlowAccessibleProgress(t *testing.T) {
	f := NewFlow(testStore(t))
	tt := ui.NewTester(f.View, 900, 600)
	if _, ok := tt.Find("第 1 / 3 步"); !ok {
		t.Fatalf("progress label missing: %q", tt.Texts())
	}
	if !tt.HasText("第 1 / 3 步") || !strings.Contains(strings.Join(tt.Texts(), " "), "跳过") {
		t.Fatalf("first page texts = %q", tt.Texts())
	}
}

func TestDefaultPath(t *testing.T) {
	path, err := DefaultPath()
	if err != nil {
		t.Fatalf("DefaultPath: %v", err)
	}
	if !strings.HasSuffix(path, filepath.Join("odela", "onboarding.json")) {
		t.Fatalf("path = %q", path)
	}
}
