package browser

import (
	"errors"
	"testing"

	"github.com/egoist/mygo"
)

func TestValidateURL(t *testing.T) {
	for _, raw := range []string{
		"https://example.com",
		"http://example.com/a?b=1",
		"https://例子.测试/路径",
	} {
		if _, err := ValidateURL(raw); err != nil {
			t.Errorf("ValidateURL(%q) = %v", raw, err)
		}
	}
	for _, raw := range []string{
		"",
		"example.com",
		"javascript:alert(1)",
		"file:///tmp/x",
		"data:text/html,hi",
		"about:blank",
		"ftp://example.com",
		"https:///nohost",
	} {
		if _, err := ValidateURL(raw); err == nil {
			t.Errorf("ValidateURL(%q) accepted", raw)
		}
	}
}

func TestTabHistoryAndTitle(t *testing.T) {
	p, _ := testPane(t)

	tab, err := p.NewTab("https://example.com/a")
	if err != nil {
		t.Fatalf("NewTab: %v", err)
	}
	if tab.Url != "https://example.com/a" || !tab.Active {
		t.Fatalf("tab = %+v", tab)
	}
	if tabs := p.Tabs(); len(tabs) != 1 || tabs[0].Id != tab.Id {
		t.Fatalf("tabs = %+v", tabs)
	}

	page := activeFake(t, p)
	page.titleEvent(&mygo.TitleEvent{Title: "Example"})
	if got := p.Tabs()[0].Title; got != "Example" {
		t.Fatalf("title = %q", got)
	}

	history, err := p.History(10)
	if err != nil {
		t.Fatalf("History: %v", err)
	}
	if len(history) != 1 || history[0].Url != "https://example.com/a" || history[0].Title != "Example" {
		t.Fatalf("history = %+v", history)
	}

	if _, err := p.Navigate("https://example.com/b"); err != nil {
		t.Fatalf("Navigate: %v", err)
	}
	history, _ = p.History(10)
	if len(history) != 2 || history[0].Url != "https://example.com/b" {
		t.Fatalf("history after navigate = %+v", history)
	}

	if err := p.ClearHistory(); err != nil {
		t.Fatalf("ClearHistory: %v", err)
	}
	history, _ = p.History(10)
	if len(history) != 0 {
		t.Fatalf("history after clear = %+v", history)
	}

	if _, err := p.Navigate("javascript:alert(1)"); !errors.Is(err, ErrInvalidURL) {
		t.Fatalf("Navigate javascript err = %v", err)
	}
	if _, err := p.NewTab("file:///etc/passwd"); !errors.Is(err, ErrInvalidURL) {
		t.Fatalf("NewTab file err = %v", err)
	}
}

func TestTabsSelectAndClose(t *testing.T) {
	p, _ := testPane(t)
	first, err := p.NewTab("https://a.example/")
	if err != nil {
		t.Fatal(err)
	}
	second, err := p.NewTab("https://b.example/")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := p.SelectTab(first.Id); err != nil {
		t.Fatalf("SelectTab: %v", err)
	}
	if got := p.Tabs()[0]; !got.Active || got.Id != first.Id {
		t.Fatalf("selected tab = %+v", got)
	}
	if err := p.CloseTab(first.Id); err != nil {
		t.Fatalf("CloseTab: %v", err)
	}
	tabs := p.Tabs()
	if len(tabs) != 1 || tabs[0].Id != second.Id || !tabs[0].Active {
		t.Fatalf("tabs after close = %+v", tabs)
	}
	if err := p.CloseTab("missing"); err == nil {
		t.Fatal("CloseTab missing succeeded")
	}
}

func TestNavigationGuard(t *testing.T) {
	p, _ := testPane(t)
	if _, err := p.NewTab("https://example.com/"); err != nil {
		t.Fatal(err)
	}
	page := activeFake(t, p)
	blocked := &mygo.NavigateEvent{URL: "javascript:alert(1)"}
	page.willNav(blocked)
	if !blocked.DefaultPrevented() {
		t.Fatal("javascript navigation not prevented")
	}
	allowed := &mygo.NavigateEvent{URL: "https://example.org/"}
	page.willNav(allowed)
	if allowed.DefaultPrevented() {
		t.Fatal("https navigation prevented")
	}
}

func TestWindowOpenBecomesTab(t *testing.T) {
	p, _ := testPane(t)
	if _, err := p.NewTab("https://example.com/"); err != nil {
		t.Fatal(err)
	}
	page := activeFake(t, p)
	if page.openHandler == nil {
		t.Fatal("no window open handler")
	}
	if opts := page.openHandler(mygo.WindowOpenRequest{URL: "https://new.example/", UserInitiated: true}); opts != nil {
		t.Fatalf("open handler = %+v, want nil", opts)
	}
	if tabs := p.Tabs(); len(tabs) != 1 {
		t.Fatalf("tabs before flush = %+v", tabs)
	}
	p.flushPendingOpens()
	tabs := p.Tabs()
	if len(tabs) != 2 || tabs[1].Url != "https://new.example/" {
		t.Fatalf("tabs after flush = %+v", tabs)
	}

	page.openHandler(mygo.WindowOpenRequest{URL: "https://popup.example/", UserInitiated: false})
	p.flushPendingOpens()
	if tabs := p.Tabs(); len(tabs) != 2 {
		t.Fatalf("script popup opened a tab: %+v", tabs)
	}
}
