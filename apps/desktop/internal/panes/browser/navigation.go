package browser

import (
	"fmt"

	"github.com/egoist/mygo"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Navigate implements Controller.
func (p *Pane) Navigate(rawURL string) (protocol.BrowserTab, error) {
	normalized, err := ValidateURL(rawURL)
	if err != nil {
		return protocol.BrowserTab{}, err
	}
	p.mu.Lock()
	t := p.activeLocked("")
	if t == nil {
		p.mu.Unlock()
		return protocol.BrowserTab{}, ErrNoTab
	}
	t.url = normalized
	p.address = normalized
	pg := t.page
	info := t.info(true)
	p.mu.Unlock()
	if err := pg.LoadURL(normalized); err != nil {
		p.setError(fmt.Sprintf("加载失败：%v", err))
		return info, err
	}
	p.invalidate()
	return info, nil
}

// Reload implements Controller.
func (p *Pane) Reload(tabID string) (protocol.BrowserTab, error) {
	t, err := p.activeTab(tabID)
	if err != nil {
		return protocol.BrowserTab{}, err
	}
	t.page.Reload()
	return t.info(true), nil
}

// Back implements Controller.
func (p *Pane) Back(tabID string) (protocol.BrowserTab, error) {
	t, err := p.activeTab(tabID)
	if err != nil {
		return protocol.BrowserTab{}, err
	}
	t.page.GoBack()
	return t.info(true), nil
}

// Forward implements Controller.
func (p *Pane) Forward(tabID string) (protocol.BrowserTab, error) {
	t, err := p.activeTab(tabID)
	if err != nil {
		return protocol.BrowserTab{}, err
	}
	t.page.GoForward()
	return t.info(true), nil
}

// Find implements Controller.
func (p *Pane) Find(text string, forward bool) (FindResult, error) {
	t, err := p.activeTab("")
	if err != nil {
		return FindResult{}, err
	}
	res, err := t.page.FindInPage(text, mygo.FindOptions{Backward: !forward})
	if err != nil {
		return FindResult{}, fmt.Errorf("browser: find: %w", err)
	}
	matches := make([]string, res.Matches)
	for i := range matches {
		matches[i] = text
	}
	active := res.Active - 1
	return FindResult{Matches: matches, ActiveMatch: active}, nil
}

// Zoom implements Controller.
func (p *Pane) Zoom(percent int) (int, error) {
	if percent <= 0 || percent > 1000 {
		return 0, fmt.Errorf("browser: zoom %d%% out of range", percent)
	}
	t, err := p.activeTab("")
	if err != nil {
		return 0, err
	}
	factor := float64(percent) / 100
	p.mu.Lock()
	t.zoom = factor
	p.mu.Unlock()
	t.page.SetZoomFactor(factor)
	return percent, nil
}
