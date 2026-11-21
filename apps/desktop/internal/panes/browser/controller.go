package browser

import (
	"errors"
	"fmt"
	"net/url"
	"strings"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

var (
	// ErrNoWindow means the shell has not attached the MyGo window yet.
	ErrNoWindow = errors.New("browser: no window attached")
	// ErrNoTab means there is no active browser tab.
	ErrNoTab = errors.New("browser: no active tab")
	// ErrInvalidURL means a URL is not an absolute http(s) URL.
	ErrInvalidURL = errors.New("browser: URL must be absolute http or https")
)

// FindResult is the CLI-facing find result. MyGo reports counts; the match
// strings are the query, once per occurrence.
type FindResult struct {
	Matches     []string `json:"matches"`
	ActiveMatch int      `json:"activeMatch"`
}

// Controller is the browser pane's surface for the CLI Dispatcher. It is safe
// from any goroutine.
type Controller interface {
	Tabs() []protocol.BrowserTab
	NewTab(url string) (protocol.BrowserTab, error)
	CloseTab(tabID string) error
	SelectTab(tabID string) (protocol.BrowserTab, error)
	History(limit int) ([]protocol.HistoryEntry, error)
	ClearHistory() error
	Open(url string) (protocol.BrowserTab, error)
	Navigate(url string) (protocol.BrowserTab, error)
	Reload(tabID string) (protocol.BrowserTab, error)
	Back(tabID string) (protocol.BrowserTab, error)
	Forward(tabID string) (protocol.BrowserTab, error)
	Find(text string, forward bool) (FindResult, error)
	Zoom(percent int) (int, error)
	Click(selector string) error
	Fill(selector, text string) error
	Type(selector, text string) error
	Press(key string) error
	Snapshot() (protocol.BrowserSnapshot, error)
	Screenshot(output string) (protocol.Screenshot, error)
	Eval(script string) (protocol.EvalResult, error)
	ContentFile(path string) error
	ContentHTML(html string) error
	Downloads(limit int) ([]Download, error)
}

// ValidateURL accepts only absolute http and https URLs. It is the single gate
// for the address bar, tabs and the CLI; OnWillNavigate is a second gate for
// pages that navigate themselves.
func ValidateURL(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "", ErrInvalidURL
	}
	u, err := url.Parse(raw)
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrInvalidURL, err)
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return "", ErrInvalidURL
	}
	if u.Host == "" {
		return "", ErrInvalidURL
	}
	return u.String(), nil
}

func allowedNavigation(raw string) bool {
	if raw == "about:blank" {
		return true
	}
	u, err := url.Parse(raw)
	if err != nil {
		return false
	}
	return (u.Scheme == "http" || u.Scheme == "https") && u.Host != ""
}

func (p *Pane) activeTab(tabID string) (*browserTab, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	t := p.activeLocked(tabID)
	if t == nil {
		return nil, ErrNoTab
	}
	return t, nil
}

// activeLocked returns tabID, or the active tab when tabID is empty. Callers
// hold p.mu.
func (p *Pane) activeLocked(tabID string) *browserTab {
	if tabID == "" {
		for _, t := range p.tabs {
			if t.id == p.active {
				return t
			}
		}
		return nil
	}
	for _, t := range p.tabs {
		if t.id == tabID {
			return t
		}
	}
	return nil
}

var _ Controller = (*Pane)(nil)

func mustParseURL(raw string) *url.URL {
	u, err := url.Parse(raw)
	if err != nil {
		return nil
	}
	return u
}
