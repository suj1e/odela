// Package harness defines the adapter contract between core and a harness
// process. It holds interfaces, capabilities and the registry only; concrete
// harnesses live in their own packages and never leak raw harness frames
// upward.
package harness

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"sync"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// ErrUnknownAdapter is returned when no adapter is registered for an id.
var ErrUnknownAdapter = errors.New("unknown harness adapter")

// Capabilities is the explicit feature set an adapter supports. Core hides
// entry points for unsupported features instead of failing at runtime.
type Capabilities struct {
	UI        []protocol.UiRequestMethod
	HostTools bool
	Subagents bool
	Fork      bool
	Resume    bool
}

// SupportsUI reports whether the adapter can route the given UI method.
func (c Capabilities) SupportsUI(method protocol.UiRequestMethod) bool {
	for _, supported := range c.UI {
		if supported == method {
			return true
		}
	}
	return false
}

// SpawnInput describes the process an adapter should start. SessionID is the
// core-owned id so adapters can stamp workspace events with it.
type SpawnInput struct {
	SessionID    string
	Cwd          string
	SessionFile  string
	Model        string
	ApprovalMode string
}

// Adapter translates one harness protocol into workspace commands and events.
// Adapters must not import transport or UI packages.
type Adapter interface {
	// ID returns the stable harness identifier used in session records.
	ID() protocol.HarnessId
	// Capabilities declares what the adapter can do. It is static per adapter.
	Capabilities() Capabilities
	// Spawn starts a harness process, resuming SessionFile when non-empty.
	Spawn(ctx context.Context, input SpawnInput) (Process, error)
	// ReadTranscript rebuilds workspace messages from the native session file.
	ReadTranscript(ctx context.Context, record protocol.Session) ([]protocol.Message, error)
}

// SubagentReader is implemented by harnesses that can read a child transcript.
type SubagentReader interface {
	SubagentMessages(ctx context.Context, subagentID, sessionFile string, fromByte int) ([]protocol.Message, int, error)
}

// WordPredictor is implemented by harnesses that can suggest the next word
// for a host-rendered composer.
type WordPredictor interface {
	PredictWord(ctx context.Context, text string, cursor int) (string, error)
}

// Process is a running harness process.
type Process interface {
	// Events streams normalized workspace events. The adapter sets every
	// field except Seq; core assigns monotonic sequence numbers.
	Events() <-chan protocol.Event
	// Send encodes and delivers one workspace command to the harness.
	Send(ctx context.Context, cmd protocol.Command) error
	// Close terminates the process and releases its resources.
	Close(ctx context.Context) error
}

// NativeSessionReporter is implemented by processes that learn the harness's
// native session file after startup (for example from OMP's get_state). Core
// records the reported path so a later resume uses the real file.
type NativeSessionReporter interface {
	NativeSessionFile() string
}

// StateReporter is implemented by processes that can expose live harness state
// such as model, thinking level and context usage. Snapshots include it when
// present; harnesses without an equivalent state simply leave it nil.
type StateReporter interface {
	State() *protocol.SessionState
}

// Registry maps harness ids to adapters. It is safe for concurrent use.
type Registry struct {
	mu       sync.RWMutex
	adapters map[protocol.HarnessId]Adapter
}

// NewRegistry returns an empty adapter registry.
func NewRegistry() *Registry {
	return &Registry{adapters: make(map[protocol.HarnessId]Adapter)}
}

// Register adds an adapter. Registering a duplicate id or an adapter without
// an id is an error.
func (r *Registry) Register(adapter Adapter) error {
	if adapter == nil {
		return errors.New("harness: nil adapter")
	}
	id := adapter.ID()
	if id == "" {
		return errors.New("harness: adapter has empty id")
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, exists := r.adapters[id]; exists {
		return fmt.Errorf("harness: adapter %q already registered", id)
	}
	r.adapters[id] = adapter
	return nil
}

// Lookup returns the adapter registered for id.
func (r *Registry) Lookup(id protocol.HarnessId) (Adapter, error) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	adapter, ok := r.adapters[id]
	if !ok {
		return nil, fmt.Errorf("%w: %q", ErrUnknownAdapter, id)
	}
	return adapter, nil
}

// IDs lists registered harness ids in stable order.
func (r *Registry) IDs() []protocol.HarnessId {
	r.mu.RLock()
	defer r.mu.RUnlock()
	ids := make([]protocol.HarnessId, 0, len(r.adapters))
	for id := range r.adapters {
		ids = append(ids, id)
	}
	sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })
	return ids
}
