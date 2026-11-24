package settings

import (
	"reflect"
	"slices"
	"testing"

	"github.com/egoist/mygo/ui"
)

func TestViewTabOrderFollowsPrototype(t *testing.T) {
	v := New(testStore(t))
	tt := ui.NewTester(v.View, 900, 700)
	texts := tt.Texts()
	last := -1
	for _, label := range []string{"常规", "外观", "提醒", "本机", "更新"} {
		at := slices.Index(texts, label)
		if at < 0 {
			t.Fatalf("tab %q missing from %q", label, texts)
		}
		if at <= last {
			t.Fatalf("tab %q is out of order in %q", label, texts)
		}
		last = at
	}
}

func TestViewNavigationIsVerticalSidebar(t *testing.T) {
	v := New(testStore(t))
	tt := ui.NewTester(v.View, 900, 700)
	nav, ok := tt.Find("设置分栏")
	if !ok {
		t.Fatalf("settings nav not found: %q", tt.Texts())
	}
	content, ok := tt.Find("语言")
	if !ok {
		t.Fatalf("general content not found: %q", tt.Texts())
	}
	if nav.X >= content.X {
		t.Fatalf("nav is not left of content: nav=%+v content=%+v", nav, content)
	}
	if nav.H < content.H {
		t.Fatalf("nav is not a full-height sidebar: nav=%+v content=%+v", nav, content)
	}
	general, _ := tt.Find("常规")
	appearance, _ := tt.Find("外观")
	if appearance.Y <= general.Y {
		t.Fatalf("nav items are not vertical: general=%+v appearance=%+v", general, appearance)
	}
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

func TestViewWorkingEffectDefaultsToPaperPlaneAndSaves(t *testing.T) {
	store := testStore(t)
	v := New(store)
	tt := ui.NewTester(v.View, 900, 700)
	if err := tt.Click("外观"); err != nil {
		t.Fatalf("click appearance: %v", err)
	}
	tt.Frame()
	for _, want := range []string{"Agent Working Effects", "Neon Border", "Paper Plane Orbit", "None"} {
		if !tt.HasText(want) {
			t.Fatalf("working effects missing %q in %q", want, tt.Texts())
		}
	}
	if got := v.Settings().Appearance.WorkingEffect; got != WorkingEffectPaperPlane {
		t.Fatalf("default effect = %q", got)
	}
	if err := tt.Click("Working effect Neon Border"); err != nil {
		t.Fatalf("select neon: %v", err)
	}
	tt.Frame()
	got, err := store.Load()
	if err != nil {
		t.Fatal(err)
	}
	if got.Appearance.WorkingEffect != WorkingEffectNeon {
		t.Fatalf("saved effect = %q, want neon", got.Appearance.WorkingEffect)
	}
	if v.Settings().Appearance.WorkingEffect != WorkingEffectNeon {
		t.Fatalf("view effect = %q", v.Settings().Appearance.WorkingEffect)
	}
}
