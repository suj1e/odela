package shell

import (
	"errors"
	"sync"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Registry holds the shell's panes in display order, along with focus and
// visibility. It is safe for concurrent reads and writes; views use Infos and
// FocusedPane to take a snapshot per frame.
type Registry struct {
	mu      sync.RWMutex
	order   []Pane
	byID    map[string]Pane
	visible map[string]bool
	focused string
}

// NewRegistry returns an empty pane registry.
func NewRegistry() *Registry {
	return &Registry{
		byID:    make(map[string]Pane),
		visible: make(map[string]bool),
	}
}

// Register adds p at the end of the rail. A duplicate ID is ignored and
// reported as false. The first visible pane takes the focus.
func (r *Registry) Register(p Pane) bool {
	if p == nil || p.ID() == "" {
		return false
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, exists := r.byID[p.ID()]; exists {
		return false
	}
	r.byID[p.ID()] = p
	r.order = append(r.order, p)
	r.visible[p.ID()] = true
	if r.focused == "" {
		r.focused = p.ID()
	}
	return true
}

// Pane returns the pane with id.
func (r *Registry) Pane(id string) (Pane, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	p, ok := r.byID[id]
	return p, ok
}

// Panes returns the panes in display order.
func (r *Registry) Panes() []Pane {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]Pane, len(r.order))
	copy(out, r.order)
	return out
}

// FocusedPane returns the pane holding the focus.
func (r *Registry) FocusedPane() (Pane, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	p, ok := r.byID[r.focused]
	if !ok {
		return nil, false
	}
	return p, true
}

// FocusedID returns the ID of the focused pane, empty when none.
func (r *Registry) FocusedID() string {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.focused
}

// Focus moves the focus to id. It reports false for an unknown or hidden pane.
func (r *Registry) Focus(id string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, ok := r.byID[id]; !ok {
		return false
	}
	if !r.visible[id] {
		return false
	}
	r.focused = id
	return true
}

// IsVisible reports whether pane id is currently shown.
func (r *Registry) IsVisible(id string) bool {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.visible[id]
}

// SetVisible shows or hides a pane. Hiding the focused pane moves the focus to
// the next visible pane in rail order, if there is one. Unknown IDs report
// false.
func (r *Registry) SetVisible(id string, visible bool) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, ok := r.byID[id]; !ok {
		return false
	}
	r.visible[id] = visible
	if !visible && r.focused == id {
		r.focused = r.nextVisibleLocked(id)
	}
	return true
}

// Toggle flips a pane's visibility and reports the new state.
func (r *Registry) Toggle(id string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, ok := r.byID[id]; !ok {
		return false
	}
	visible := !r.visible[id]
	r.visible[id] = visible
	if !visible && r.focused == id {
		r.focused = r.nextVisibleLocked(id)
	}
	return visible
}

// Close removes a pane from the registry, as closing a tab does. Panes added
// afterwards keep their order. Closing the focused pane moves the focus to the
// next visible pane, if there is one.
func (r *Registry) Close(id string) bool {
	p, ok := r.remove(id)
	if !ok {
		return false
	}
	_ = closePane(p)
	return true
}

// CloseAll removes every pane and closes those that own resources. It is safe
// to call more than once.
func (r *Registry) CloseAll() error {
	r.mu.Lock()
	panes := append([]Pane(nil), r.order...)
	r.order = nil
	r.byID = make(map[string]Pane)
	r.visible = make(map[string]bool)
	r.focused = ""
	r.mu.Unlock()

	var errs []error
	for _, p := range panes {
		if err := closePane(p); err != nil {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}

func (r *Registry) remove(id string) (Pane, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	p, ok := r.byID[id]
	if !ok {
		return nil, false
	}
	delete(r.byID, id)
	delete(r.visible, id)
	for i, candidate := range r.order {
		if candidate == p {
			r.order = append(r.order[:i], r.order[i+1:]...)
			break
		}
	}
	if r.focused == id {
		r.focused = r.nextVisibleLocked("")
	}
	return p, true
}

func closePane(p Pane) error {
	if c, ok := p.(Closer); ok {
		return c.Close()
	}
	return nil
}

// Infos returns a contract-shaped snapshot of every pane for the status view.
func (r *Registry) Infos() []protocol.Pane {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]protocol.Pane, 0, len(r.order))
	for _, p := range r.order {
		id := p.ID()
		out = append(out, protocol.Pane{
			Id:      id,
			Kind:    p.Kind(),
			Title:   p.Title(),
			Focused: id == r.focused,
			Visible: r.visible[id],
		})
	}
	return out
}

// nextVisibleLocked returns the first visible pane after skip in rail order.
func (r *Registry) nextVisibleLocked(skip string) string {
	passed := skip == ""
	for _, p := range r.order {
		id := p.ID()
		if !passed {
			if id == skip {
				passed = true
			}
			continue
		}
		if r.visible[id] {
			return id
		}
	}
	// Wrap around once.
	for _, p := range r.order {
		id := p.ID()
		if r.visible[id] && id != skip {
			return id
		}
	}
	return ""
}
