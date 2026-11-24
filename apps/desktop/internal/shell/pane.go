// Package shell owns the desktop window frame: the pane interface, pane
// registry, focus and visibility, the three-column layout and the command bus.
package shell

import (
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Closer is implemented by panes that own resources, as a WebView, a SQLite
// connection or a terminal process. The shell calls it when a pane closes or
// the window goes away.
type Closer interface {
	Close() error
}

// Pane is one built-in surface of the shell. Panes never import each other and
// never change another pane's state; they interact through the shell's command
// bus.
type Pane interface {
	// ID is stable for the life of a pane instance, as "chat" or "files-1".
	ID() string
	// Kind is the public pane kind from the control contract.
	Kind() protocol.PaneKind
	// Title is the user-facing name, shown in the pane rail.
	Title() string
	// View builds the pane's content. The shell gives it the center column.
	View(c *ui.Context)
}

// PaneContent is implemented by dock panes that let the shell draw the card
// header. Content draws only the pane body, below the shell's header.
type PaneContent interface {
	Content(c *ui.Context)
}

// TabTitle is implemented by panes whose tab should name the open instance,
// as a file, site or shell does, rather than the pane kind.
type TabTitle interface {
	TabTitle() string
}

// HeaderActions lets the chat pane put session tools in the conversation
// header instead of attaching a menu to the composer.
type HeaderActions interface {
	HeaderActions(c *ui.Context)
}
