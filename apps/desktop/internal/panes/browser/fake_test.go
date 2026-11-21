package browser

import (
	"errors"
	"testing"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"
)

type fakePage struct {
	url        string
	html       string
	title      string
	zoom       float64
	loading    bool
	canBack    bool
	canForward bool
	destroyed  bool

	findResult      mygo.FindResult
	findErr         error
	findOpts        []mygo.FindOptions
	lastFind        string
	evalValue       any
	evalErr         error
	shot            []byte
	screenshotCalls int

	willNav     func(*mygo.NavigateEvent)
	didNav      func(string)
	titleEvent  func(*mygo.TitleEvent)
	willDL      func(*mygo.DownloadEvent)
	dlDone      func(*mygo.Download)
	openHandler func(mygo.WindowOpenRequest) *mygo.WindowOptions
}

func newFakePage() *fakePage { return &fakePage{zoom: 1} }

func (f *fakePage) LoadURL(raw string) error {
	f.url = raw
	f.loading = false
	if f.didNav != nil {
		f.didNav(raw)
	}
	return nil
}
func (f *fakePage) LoadHTML(html, _ string) { f.html = html }
func (f *fakePage) Reload()                 { f.loading = true }
func (f *fakePage) GoBack()                 { f.canForward = true }
func (f *fakePage) GoForward()              { f.canBack = true }
func (f *fakePage) CanGoBack() bool         { return f.canBack }
func (f *fakePage) CanGoForward() bool      { return f.canForward }
func (f *fakePage) URL() string             { return f.url }
func (f *fakePage) IsLoading() bool         { return f.loading }
func (f *fakePage) SetZoomFactor(v float64) { f.zoom = v }
func (f *fakePage) ZoomFactor() float64     { return f.zoom }
func (f *fakePage) FindInPage(text string, opts mygo.FindOptions) (mygo.FindResult, error) {
	f.lastFind = text
	f.findOpts = append(f.findOpts, opts)
	return f.findResult, f.findErr
}
func (f *fakePage) StopFindInPage()          { f.lastFind = "" }
func (f *fakePage) Eval(string) (any, error) { return f.evalValue, f.evalErr }
func (f *fakePage) Screenshot() ([]byte, error) {
	f.screenshotCalls++
	if f.shot == nil {
		return nil, errors.New("no screenshot")
	}
	return f.shot, nil
}
func (f *fakePage) Destroy()                 { f.destroyed = true }
func (f *fakePage) Native() ui.NativeWebView { return nil }
func (f *fakePage) OnWillNavigate(fn func(*mygo.NavigateEvent)) func() {
	f.willNav = fn
	return func() {}
}
func (f *fakePage) OnDidNavigate(fn func(string)) func() {
	f.didNav = fn
	return func() {}
}
func (f *fakePage) OnPageTitleUpdated(fn func(*mygo.TitleEvent)) func() {
	f.titleEvent = fn
	return func() {}
}
func (f *fakePage) OnWillDownload(fn func(*mygo.DownloadEvent)) func() {
	f.willDL = fn
	return func() {}
}
func (f *fakePage) OnDownloadDone(fn func(*mygo.Download)) func() {
	f.dlDone = fn
	return func() {}
}
func (f *fakePage) SetWindowOpenHandler(fn func(mygo.WindowOpenRequest) *mygo.WindowOptions) {
	f.openHandler = fn
}

func testPane(t *testing.T) (*Pane, *memoryStore) {
	t.Helper()
	store := newMemoryStore()
	p := newPane(store, func() (tabPage, error) { return newFakePage(), nil })
	p.userDataDir = t.TempDir()
	p.downloadsDir = t.TempDir()
	return p, store
}

func activeFake(t *testing.T, p *Pane) *fakePage {
	t.Helper()
	tab, err := p.activeTab("")
	if err != nil {
		t.Fatalf("active tab: %v", err)
	}
	page, ok := tab.page.(*fakePage)
	if !ok {
		t.Fatalf("page is %T", tab.page)
	}
	return page
}

var _ tabPage = (*fakePage)(nil)
