package browser

import (
	"testing"

	"github.com/egoist/mygo/ui"
)

func TestContentEmptyStateMatchesPrototype(t *testing.T) {
	p, _ := testPane(t)
	tt := ui.NewTester(p.Content, 640, 480)
	for _, want := range []string{
		"浏览器尚未就绪",
		"窗口就绪并打开标签页后显示页面",
		"页面以不受信任方式加载",
	} {
		if !tt.HasText(want) {
			t.Fatalf("texts %q missing %q", tt.Texts(), want)
		}
	}
}

func TestContentAddressBarNavigates(t *testing.T) {
	p, _ := testPane(t)
	if _, err := p.NewTab("https://example.com/"); err != nil {
		t.Fatal(err)
	}
	page := activeFake(t, p)
	tt := ui.NewTester(p.Content, 640, 480)

	field, ok := tt.AccessByRole(ui.RoleTextField, "")
	if !ok || field.Value != "https://example.com/" {
		t.Fatalf("address field = %+v, %v", field, ok)
	}

	p.storeAddress("https://example.org/")
	tt.Frame()
	if err := tt.Click("转到"); err != nil {
		t.Fatalf("click 转到: %v", err)
	}
	if page.url != "https://example.org/" {
		t.Fatalf("page url = %q", page.url)
	}
	if p.address != "https://example.org/" {
		t.Fatalf("pane address = %q", p.address)
	}
}

func TestContentLongAddressStaysIntact(t *testing.T) {
	p, _ := testPane(t)
	long := "https://example.com/a/very/long/path/that/keeps/going?tab=1&query=long"
	if _, err := p.NewTab(long); err != nil {
		t.Fatal(err)
	}
	tt := ui.NewTester(p.Content, 640, 480)
	field, ok := tt.AccessByRole(ui.RoleTextField, "")
	if !ok {
		t.Fatalf("address field missing; texts %q", tt.Texts())
	}
	if field.Value != long {
		t.Fatalf("address value = %q, want %q", field.Value, long)
	}
	// The toolbar must leave the field most of the card width so a URL is
	// readable, not clipped to a handful of characters.
	if field.Bounds.W < 240 {
		t.Fatalf("address field width = %.1f, want at least 240", field.Bounds.W)
	}
}

func TestContentTabStripAndZoom(t *testing.T) {
	p, _ := testPane(t)
	if _, err := p.NewTab("https://example.com/"); err != nil {
		t.Fatal(err)
	}
	page := activeFake(t, p)
	tt := ui.NewTester(p.Content, 640, 480)

	if err := tt.Click("＋"); err != nil {
		t.Fatalf("click new tab: %v", err)
	}
	tt.Frame()
	if tabs := p.Tabs(); len(tabs) != 2 {
		t.Fatalf("tabs = %+v", tabs)
	}
	for _, want := range []string{"example.com", "新标签页"} {
		if !tt.HasText(want) {
			t.Fatalf("texts %q missing %q", tt.Texts(), want)
		}
	}

	if err := tt.Click("example.com"); err != nil {
		t.Fatalf("click tab: %v", err)
	}
	tt.Frame()
	if got := p.Tabs(); got[0].Active != true {
		t.Fatalf("tabs after select = %+v", got)
	}
	if err := tt.Click("+"); err != nil {
		t.Fatalf("click zoom in: %v", err)
	}
	tt.Frame()
	if page.zoom != 1.1 {
		t.Fatalf("page zoom = %v", page.zoom)
	}
	if !tt.HasText("110%") {
		t.Fatalf("texts %q missing 110%%", tt.Texts())
	}
}
