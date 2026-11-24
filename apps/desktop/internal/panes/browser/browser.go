// Package browser is the browser pane: tabs, an address bar, find, zoom,
// downloads, history and a CLI-facing Controller. Every tab is one untrusted
// MyGo WebView; only the active tab's WebView is in the view.
package browser

import (
	"errors"
	"strings"
	"sync"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// Pane is the built-in browser.
type Pane struct {
	mu           sync.Mutex
	win          *mygo.Window
	factory      pageFactory
	tabs         []*browserTab
	active       string
	nextTab      int
	address      string
	lastError    string
	lastCtx      *ui.Context
	pendingOpen  []string
	captureQueue []captureRequest

	findOpen        bool
	findQuery       string
	findCurrent     int
	findMatches     int
	lastFindQuery   string
	lastFindCurrent int

	storeMu      sync.Mutex
	store        Store
	storeErr     error
	storePath    string
	userDataDir  string
	downloadsDir string
}

// New returns the browser pane. It creates no WebView until the shell attaches
// a window and a tab is opened.
func New() *Pane {
	return &Pane{}
}

func newPane(store Store, factory pageFactory) *Pane {
	return &Pane{store: store, factory: factory}
}

// ID implements shell.Pane.
func (*Pane) ID() string { return "browser" }

// Kind implements shell.Pane.
func (*Pane) Kind() protocol.PaneKind { return protocol.PaneKindBrowser }

// Title implements shell.Pane.
func (*Pane) Title() string { return i18n.L("浏览器") }

// TabTitle names the active page, then its host, then the pane kind.
func (p *Pane) TabTitle() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, tab := range p.tabs {
		if tab.id != p.active {
			continue
		}
		if title := strings.TrimSpace(tab.title); title != "" {
			return title
		}
		if parsed := mustParseURL(tab.url); parsed != nil && parsed.Host != "" {
			return parsed.Host
		}
		if tab.url != "" {
			return tab.url
		}
	}
	return i18n.L("浏览器")
}

// Attach implements shell.WindowAttachable. It starts an empty tab once the
// window exists.
func (p *Pane) Attach(win *mygo.Window) error {
	if win == nil {
		return ErrNoWindow
	}
	p.mu.Lock()
	p.win = win
	p.factory = p.newRealPage
	empty := len(p.tabs) == 0
	p.mu.Unlock()
	if err := p.ensureStore(); err != nil {
		// The pane still works; history and downloads will show an error.
		p.setError(err.Error())
	}
	if empty {
		if _, err := p.NewTab(""); err != nil {
			p.setError(err.Error())
			return err
		}
	}
	win.OnClosed(func() { _ = p.Close() })
	return nil
}

// View implements shell.Pane.
func (p *Pane) setError(msg string) {
	if msg == "" {
		return
	}
	p.mu.Lock()
	p.lastError = msg
	p.mu.Unlock()
	p.invalidate()
}

func (p *Pane) invalidate() {
	p.mu.Lock()
	c := p.lastCtx
	p.mu.Unlock()
	if c != nil {
		c.Invalidate()
	}
}

// Close destroys the pages and the store when the window closes.
func (p *Pane) Close() error {
	p.mu.Lock()
	tabs := p.tabs
	p.tabs = nil
	p.active = ""
	p.lastCtx = nil
	p.mu.Unlock()
	for _, t := range tabs {
		if t.page != nil {
			t.page.Destroy()
		}
	}
	p.storeMu.Lock()
	store := p.store
	p.store = nil
	p.storeMu.Unlock()
	if store != nil {
		return store.Close()
	}
	return nil
}

var errScreenshotTimeout = errors.New("browser: screenshot timed out waiting for a UI frame; keep the browser pane visible and retry")

var _ shell.Pane = (*Pane)(nil)
var _ shell.PaneContent = (*Pane)(nil)
var _ shell.WindowAttachable = (*Pane)(nil)
