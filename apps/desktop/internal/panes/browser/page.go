package browser

import (
	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// tabPage is the slice of a page the pane drives. *mygo.Page and WebView
// provide it for real tabs; tests use a fake so tab, address and history logic
// run without a window or web engine.
type tabPage interface {
	LoadURL(url string) error
	LoadHTML(html, baseURL string)
	Reload()
	GoBack()
	GoForward()
	CanGoBack() bool
	CanGoForward() bool
	URL() string
	IsLoading() bool
	SetZoomFactor(f float64)
	ZoomFactor() float64
	FindInPage(text string, opts mygo.FindOptions) (mygo.FindResult, error)
	StopFindInPage()
	Eval(code string) (any, error)
	Screenshot() ([]byte, error)
	Destroy()
	Native() ui.NativeWebView

	OnWillNavigate(fn func(*mygo.NavigateEvent)) func()
	OnDidNavigate(fn func(url string)) func()
	OnPageTitleUpdated(fn func(*mygo.TitleEvent)) func()
	OnWillDownload(fn func(*mygo.DownloadEvent)) func()
	OnDownloadDone(fn func(*mygo.Download)) func()
	SetWindowOpenHandler(fn func(mygo.WindowOpenRequest) *mygo.WindowOptions)
}

// mygoPage adapts one *mygo.WebView and its *mygo.Page.
type mygoPage struct {
	view *mygo.WebView
	page *mygo.Page
}

func (p *mygoPage) LoadURL(url string) error { return p.page.LoadURL(url) }
func (p *mygoPage) LoadHTML(html, baseURL string) {
	p.page.LoadHTML(html, baseURL)
}
func (p *mygoPage) Reload()                       { p.page.Reload() }
func (p *mygoPage) GoBack()                       { p.page.GoBack() }
func (p *mygoPage) GoForward()                    { p.page.GoForward() }
func (p *mygoPage) CanGoBack() bool               { return p.page.CanGoBack() }
func (p *mygoPage) CanGoForward() bool            { return p.page.CanGoForward() }
func (p *mygoPage) URL() string                   { return p.page.URL() }
func (p *mygoPage) IsLoading() bool               { return p.page.IsLoading() }
func (p *mygoPage) SetZoomFactor(f float64)       { p.page.SetZoomFactor(f) }
func (p *mygoPage) ZoomFactor() float64           { return p.page.ZoomFactor() }
func (p *mygoPage) Destroy()                      { p.view.Destroy() }
func (p *mygoPage) Native() ui.NativeWebView      { return p.view }
func (p *mygoPage) StopFindInPage()               { p.page.StopFindInPage() }
func (p *mygoPage) Eval(code string) (any, error) { return p.page.Eval(code) }

func (p *mygoPage) FindInPage(text string, opts mygo.FindOptions) (mygo.FindResult, error) {
	return p.page.FindInPage(text, opts)
}

// CapturePage uses the WebView's screenshot API. *mygo.Page has none; the
// spike's trap is easy to walk into.
func (p *mygoPage) Screenshot() ([]byte, error) { return p.view.CapturePage() }

func (p *mygoPage) OnWillNavigate(fn func(*mygo.NavigateEvent)) func() {
	return p.page.OnWillNavigate(fn)
}
func (p *mygoPage) OnDidNavigate(fn func(string)) func() {
	return p.page.OnDidNavigate(fn)
}
func (p *mygoPage) OnPageTitleUpdated(fn func(*mygo.TitleEvent)) func() {
	return p.page.OnPageTitleUpdated(fn)
}
func (p *mygoPage) OnWillDownload(fn func(*mygo.DownloadEvent)) func() {
	return p.page.OnWillDownload(fn)
}
func (p *mygoPage) OnDownloadDone(fn func(*mygo.Download)) func() {
	return p.page.OnDownloadDone(fn)
}
func (p *mygoPage) SetWindowOpenHandler(fn func(mygo.WindowOpenRequest) *mygo.WindowOptions) {
	p.page.SetWindowOpenHandler(fn)
}

var _ tabPage = (*mygoPage)(nil)

// pageFactory makes a tab's page. The real one comes from the attached window;
// tests replace it.
type pageFactory func() (tabPage, error)

// newRealPage creates an untrusted WebView in the attached window.
func (p *Pane) newRealPage() (tabPage, error) {
	p.mu.Lock()
	win := p.win
	p.mu.Unlock()
	if win == nil {
		return nil, ErrNoWindow
	}
	view, err := win.NewWebView(mygo.WebViewOptions{
		Page: mygo.PageOptions{
			Untrusted:  true,
			ZoomFactor: 1,
		},
	})
	if err != nil {
		return nil, err
	}
	return &mygoPage{view: view, page: view.Page()}, nil
}

// browserTab is the in-memory state of one tab.
type browserTab struct {
	id    string
	page  tabPage
	title string
	url   string
	zoom  float64
}

func (t *browserTab) info(active bool) protocol.BrowserTab {
	loading := false
	if t.page != nil {
		loading = t.page.IsLoading()
	}
	return protocol.BrowserTab{
		Active:  active,
		Id:      t.id,
		Title:   t.title,
		Url:     t.url,
		Loading: &loading,
	}
}
