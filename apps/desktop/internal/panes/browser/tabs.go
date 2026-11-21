package browser

import (
	"fmt"
	"time"

	"github.com/egoist/mygo"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func (p *Pane) bindPage(t *browserTab, pg tabPage) {
	pg.OnWillNavigate(func(e *mygo.NavigateEvent) {
		if !allowedNavigation(e.URL) {
			e.PreventDefault()
			p.setError(fmt.Sprintf("已阻止不安全的导航：%s", e.URL))
		}
	})
	pg.OnDidNavigate(func(rawURL string) {
		p.navigated(t, rawURL)
	})
	pg.OnPageTitleUpdated(func(e *mygo.TitleEvent) {
		p.titleChanged(t, e.Title)
	})
	pg.OnWillDownload(func(e *mygo.DownloadEvent) {
		path, err := p.downloadPath(e.SuggestedName)
		if err != nil {
			e.PreventDefault()
			p.setError(fmt.Sprintf("下载被取消：%v", err))
			return
		}
		e.Path = path
	})
	pg.OnDownloadDone(func(d *mygo.Download) {
		p.downloadDone(d)
	})
	pg.SetWindowOpenHandler(func(req mygo.WindowOpenRequest) *mygo.WindowOptions {
		// Open user-initiated http(s) links as tabs. Return nil so no native
		// popup window is created.
		if !req.UserInitiated {
			return nil
		}
		normalized, err := ValidateURL(req.URL)
		if err != nil {
			p.setError(fmt.Sprintf("已阻止打开：%s", req.URL))
			return nil
		}
		p.mu.Lock()
		p.pendingOpen = append(p.pendingOpen, normalized)
		p.mu.Unlock()
		p.invalidate()
		return nil
	})
}

func (p *Pane) navigated(t *browserTab, rawURL string) {
	if rawURL == "" || rawURL == "about:blank" {
		return
	}
	entry := protocol.HistoryEntry{
		Url:       rawURL,
		Title:     "",
		VisitedAt: time.Now().UTC(),
	}
	p.mu.Lock()
	t.url = rawURL
	t.title = ""
	p.lastError = ""
	if p.active == t.id {
		p.address = rawURL
	}
	p.mu.Unlock()

	if u := mustParseURL(rawURL); u != nil && (u.Scheme == "http" || u.Scheme == "https") {
		if err := p.recordVisit(entry); err != nil {
			p.setError(err.Error())
		}
	}
	p.invalidate()
}

func (p *Pane) titleChanged(t *browserTab, title string) {
	p.mu.Lock()
	t.title = title
	rawURL := t.url
	p.mu.Unlock()
	if rawURL != "" {
		if err := p.storeUpdateTitle(rawURL, title); err != nil {
			p.setError(err.Error())
		}
	}
	p.invalidate()
}

// flushPendingOpens turns window.open requests into tabs. View calls it on the
// main thread before building, where creating a WebView is safe.
func (p *Pane) flushPendingOpens() {
	p.mu.Lock()
	pending := p.pendingOpen
	p.pendingOpen = nil
	p.mu.Unlock()
	for _, rawURL := range pending {
		if _, err := p.NewTab(rawURL); err != nil {
			p.setError(err.Error())
		}
	}
}

// Tabs implements Controller.
func (p *Pane) Tabs() []protocol.BrowserTab {
	p.mu.Lock()
	defer p.mu.Unlock()
	out := make([]protocol.BrowserTab, 0, len(p.tabs))
	for _, t := range p.tabs {
		out = append(out, t.info(p.active == t.id))
	}
	return out
}

// NewTab implements Controller. An empty URL starts a blank tab.
func (p *Pane) NewTab(rawURL string) (protocol.BrowserTab, error) {
	normalized := ""
	if rawURL != "" {
		var err error
		normalized, err = ValidateURL(rawURL)
		if err != nil {
			return protocol.BrowserTab{}, err
		}
	}
	p.mu.Lock()
	factory := p.factory
	p.mu.Unlock()
	if factory == nil {
		return protocol.BrowserTab{}, ErrNoWindow
	}
	pg, err := factory()
	if err != nil {
		return protocol.BrowserTab{}, fmt.Errorf("browser: new tab: %w", err)
	}
	p.mu.Lock()
	p.nextTab++
	t := &browserTab{
		id:   fmt.Sprintf("tab-%d", p.nextTab),
		page: pg,
		url:  normalized,
		zoom: 1,
	}
	p.tabs = append(p.tabs, t)
	p.active = t.id
	p.address = normalized
	p.mu.Unlock()

	p.bindPage(t, pg)
	p.invalidate()
	if normalized != "" {
		if err := pg.LoadURL(normalized); err != nil {
			p.setError(fmt.Sprintf("加载失败：%v", err))
			return t.info(true), err
		}
	}
	return t.info(true), nil
}

// Open implements Controller: a URL in a new tab.
func (p *Pane) Open(rawURL string) (protocol.BrowserTab, error) {
	return p.NewTab(rawURL)
}

// CloseTab implements Controller.
func (p *Pane) CloseTab(tabID string) error {
	p.mu.Lock()
	var removed *browserTab
	index := -1
	for i, t := range p.tabs {
		if t.id == tabID {
			removed, index = t, i
			break
		}
	}
	if removed == nil {
		p.mu.Unlock()
		return fmt.Errorf("browser: no tab %q", tabID)
	}
	p.tabs = append(p.tabs[:index], p.tabs[index+1:]...)
	if p.active == tabID {
		switch {
		case len(p.tabs) == 0:
			p.active = ""
			p.address = ""
		case index < len(p.tabs):
			p.active = p.tabs[index].id
			p.address = p.tabs[index].url
		default:
			p.active = p.tabs[len(p.tabs)-1].id
			p.address = p.tabs[len(p.tabs)-1].url
		}
	}
	p.mu.Unlock()
	removed.page.Destroy()
	p.invalidate()
	return nil
}

// SelectTab implements Controller.
func (p *Pane) SelectTab(tabID string) (protocol.BrowserTab, error) {
	p.mu.Lock()
	for _, t := range p.tabs {
		if t.id == tabID {
			p.active = t.id
			p.address = t.url
			info := t.info(true)
			p.mu.Unlock()
			p.invalidate()
			return info, nil
		}
	}
	p.mu.Unlock()
	return protocol.BrowserTab{}, fmt.Errorf("browser: no tab %q", tabID)
}
