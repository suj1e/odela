package desktop

import (
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// wireFileHandler lets chat tool cards reveal their paths in the files pane.
func (a *App) wireFileHandler(s *shell.Shell) {
	handler, ok := a.chat.(interface{ SetFileHandler(func(string)) })
	if !ok {
		return
	}
	handler.SetFileHandler(func(path string) {
		if a.files == nil {
			return
		}
		s.SetVisible(a.files.ID(), true)
		s.Focus(a.files.ID())
		if opener, ok := a.files.(interface{ Open(string) error }); ok {
			_ = opener.Open(path)
		}
	})
	if browser, ok := a.chat.(interface{ SetBrowserHandler(func(string)) }); ok {
		browser.SetBrowserHandler(func(url string) {
			if a.browser == nil {
				return
			}
			s.SetVisible(a.browser.ID(), true)
			s.Focus(a.browser.ID())
			if opener, ok := a.browser.(interface {
				Open(string) (protocol.BrowserTab, error)
			}); ok {
				_, _ = opener.Open(url)
			}
		})
	}
}
