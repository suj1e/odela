package shell

import (
	"errors"

	"github.com/egoist/mygo"
)

// WindowAttachable is implemented by panes that need the native window, as the
// browser pane does to create one WebView per tab. Panes that do not need it
// are left alone.
type WindowAttachable interface {
	Attach(*mygo.Window) error
}

// AttachWindow hands the window to every pane that wants it. Failures are
// joined so one pane cannot keep another from attaching.
func (s *Shell) AttachWindow(win *mygo.Window) error {
	var errs []error
	for _, pane := range s.Registry.Panes() {
		attachable, ok := pane.(WindowAttachable)
		if !ok {
			continue
		}
		if err := attachable.Attach(win); err != nil {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}
