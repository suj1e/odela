package settings

import (
	"reflect"
	"testing"

	"github.com/egoist/mygo/ui"
)

func TestMatchSettingsFindsLabelsDetailsAndPages(t *testing.T) {
	byLabel := matchSettings("主题")
	if len(byLabel) != 1 || byLabel[0].label != "主题" || byLabel[0].page != pageAppearance {
		t.Fatalf("主题 matches = %+v", byLabel)
	}
	byDetail := matchSettings("harness")
	if len(byDetail) != 1 || byDetail[0].label != "回合完成" {
		t.Fatalf("harness matches = %+v", byDetail)
	}
	if got := matchSettings("  NEON  "); len(got) != 1 || got[0].label != "Agent Working Effects" {
		t.Fatalf("case-insensitive match = %+v", got)
	}
	byPage := matchSettings("本机")
	if len(byPage) != 4 {
		t.Fatalf("本机 matches = %+v", byPage)
	}
	for _, entry := range byPage {
		if entry.page != pageMachines {
			t.Fatalf("本机 matched %q on page %d", entry.label, entry.page)
		}
	}
}

func TestMatchSettingsEmptyQuery(t *testing.T) {
	for _, query := range []string{"", "   ", "\t\n"} {
		if got := matchSettings(query); len(got) != 0 {
			t.Fatalf("query %q matched %+v", query, got)
		}
	}
}

func TestViewSearchShowsResultsAndOpensPage(t *testing.T) {
	store := testStore(t)
	v := New(store)
	tt := ui.NewTester(v.View, 900, 700)
	tt.Frame()
	if _, ok := tt.Find("设置搜索"); !ok {
		t.Fatalf("search field missing: %q", tt.Texts())
	}
	field, ok := tt.AccessByRole(ui.RoleTextField, "设置搜索")
	if !ok {
		t.Fatalf("no search text field: %q", tt.Texts())
	}
	tt.ClickAt(field.Bounds.X+field.Bounds.W/2, field.Bounds.Y+field.Bounds.H/2)
	tt.Type("文本")
	tt.Frame()
	if !tt.HasText("搜索结果") || !tt.HasText("文本缩放") {
		t.Fatalf("search results missing: %q", tt.Texts())
	}
	if tt.HasText("界面默认中文；切换后立即生效。") {
		t.Fatalf("tab body still shown under a query: %q", tt.Texts())
	}
	if err := tt.Click("文本缩放"); err != nil {
		t.Fatalf("click result: %v", err)
	}
	tt.Frame()
	if v.Tab() != pageAppearance {
		t.Fatalf("tab = %d, want appearance", v.Tab())
	}
	if v.search != "" {
		t.Fatalf("query %q not cleared after picking a result", v.search)
	}
	if !tt.HasText("主题") || tt.HasText("搜索结果") {
		t.Fatalf("appearance page not shown: %q", tt.Texts())
	}
	got, err := store.Load()
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, Default()) {
		t.Fatalf("search changed settings: %+v", got)
	}
}

func TestViewSearchEmptyStateAndClear(t *testing.T) {
	v := New(testStore(t))
	tt := ui.NewTester(v.View, 900, 700)
	tt.Frame()
	v.search = "no-such-setting"
	tt.Frame()
	if !tt.HasText("搜索结果 · 0") || !tt.HasText("没有匹配的设置") {
		t.Fatalf("empty state missing: %q", tt.Texts())
	}
	if tt.HasText("界面默认中文；切换后立即生效。") {
		t.Fatalf("tab body still shown under a query: %q", tt.Texts())
	}
	v.search = ""
	tt.Frame()
	if !tt.HasText("语言") || tt.HasText("没有匹配的设置") {
		t.Fatalf("tab body not restored: %q", tt.Texts())
	}
}
