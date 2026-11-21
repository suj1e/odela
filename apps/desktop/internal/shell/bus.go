package shell

import (
	"context"
	"errors"
	"fmt"
	"sync"
)

// ErrNoHandler is returned by Bus.Dispatch for a command nothing handles.
var ErrNoHandler = errors.New("shell: no handler for command")

// Handler runs one command. Handlers own their arguments and must be quick
// enough for the caller; long work belongs in a pane's own goroutine.
type Handler func(ctx context.Context, args map[string]any) error

// Bus is the shell's command bus. It is the seam where CLI control, the menu
// bar and host tools will later meet the same pane operations; Wave 0 only
// wires the pane lifecycle commands.
type Bus struct {
	mu       sync.RWMutex
	handlers map[string]Handler
}

// NewBus returns an empty command bus.
func NewBus() *Bus {
	return &Bus{handlers: make(map[string]Handler)}
}

// Handle registers h for name, replacing a previous handler.
func (b *Bus) Handle(name string, h Handler) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.handlers[name] = h
}

// Dispatch runs the handler for name.
func (b *Bus) Dispatch(ctx context.Context, name string, args map[string]any) error {
	b.mu.RLock()
	h := b.handlers[name]
	b.mu.RUnlock()
	if h == nil {
		return fmt.Errorf("%w: %s", ErrNoHandler, name)
	}
	return h(ctx, args)
}

// Has reports whether name has a handler.
func (b *Bus) Has(name string) bool {
	b.mu.RLock()
	defer b.mu.RUnlock()
	_, ok := b.handlers[name]
	return ok
}
