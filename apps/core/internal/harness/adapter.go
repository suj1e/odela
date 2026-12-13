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

// ErrUnavailable is returned when a harness executable cannot start because
// its binary or runtime is missing from PATH.
var ErrUnavailable = errors.New("harness executable unavailable")

// Capabilities is the explicit feature set an adapter supports. Core hides
// entry points for unsupported features instead of failing at runtime.
type Capabilities struct {
	UI              []protocol.UiRequestMethod
	Commands        bool
	CommandOutput   bool
	Queue           bool
	Steer           bool
	FollowUp        bool
	QueueRemove     bool
	QueuePromote    bool
	QueueClear      bool
	SessionTree     bool
	Branch          bool
	Fork            bool
	Goals           bool
	Btw             bool
	Auth            bool
	ModelPicker     bool
	WordPrediction  bool
	HostTools       bool
	Resume          bool
	Compaction      bool
	LiveVoice       bool
	Dictation       bool
	RuntimeControl  bool
	RuntimeControls []protocol.CommandSessionControlOp
	Shell           bool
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
type HostToolDefinition struct {
	Name        string
	Description string
	Parameters  map[string]interface{}
}

type HostURIScheme struct {
	Scheme      string
	Description string
	Writable    bool
	ContentType string
}

type SpawnInput struct {
	SessionID      string
	Cwd            string
	SessionFile    string
	Model          string
	HostTools      []HostToolDefinition
	HostURISchemes []HostURIScheme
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

// History is the resumable workspace state rebuilt from a native session.
// Tools are separate from messages because tool results are rendered as cards,
// not as transcript messages.
type History struct {
	Messages []protocol.Message
	Tools    []protocol.Tool
	Shells   []protocol.ShellExecution
}

// HistoryReader is implemented by adapters that can rebuild tool cards as well
// as transcript messages from their native session file.
type HistoryReader interface {
	ReadHistory(ctx context.Context, record protocol.Session) (History, error)
}

// Descriptor is implemented by adapters that should be offered to clients in
// the harness picker. Test adapters intentionally do not implement it.
type Descriptor interface {
	Name() string
	Check(ctx context.Context) (installed bool, version string)
}

// Summary is one selectable harness returned by harness.list.
type Summary struct {
	ID        protocol.HarnessId `json:"id"`
	Name      string             `json:"name"`
	Installed bool               `json:"installed"`
	Version   string             `json:"version,omitempty"`
}

// WordPredictor is implemented by harnesses that can suggest the next word
// for a host-rendered composer.
type WordPredictor interface {
	PredictWord(ctx context.Context, text string, cursor int) (string, error)
}

// ModelPickerRole is one role a model holds in the harness's picker.
type ModelPickerRole struct {
	Role  string
	Label string
	Auto  bool
}

// ModelPickerRow is one model in the harness's own model picker.
type ModelPickerRow struct {
	Provider      string
	ID            string
	Name          string
	Role          string
	Roles         []ModelPickerRole
	Thinking      []string
	ThinkingLevel string
	OverContext   bool
	Current       bool
}

// ModelPickerResult is the ranked catalog a harness offers to workspace
// clients. ThinkingLevels and ThinkingLevel describe the live model when the
// harness exposes them; Auto reports the session's selector when it is auto.
type ModelPickerResult struct {
	Rows           []ModelPickerRow
	Recent         int
	Total          int
	ThinkingLevels []string
	ThinkingLevel  string
	Auto           bool
}

// ModelPicker is implemented by harnesses that can list and rank models for
// a host-rendered picker.
type ModelPicker interface {
	ModelPicker(ctx context.Context, query string, limit int) (ModelPickerResult, error)
}

// AuthProvider is one provider a harness can sign in to.
type AuthProvider struct {
	ID            string
	Name          string
	Available     bool
	Authenticated bool
}

// AuthAccount is one stored credential a harness can remove.
type AuthAccount struct {
	CredentialID int
	Provider     string
	Label        string
	Detail       string
	Type         string
	Active       bool
}

// Authenticator is implemented by harnesses that expose provider auth RPC.
type Authenticator interface {
	AuthProviders(ctx context.Context) ([]AuthProvider, error)
	AuthLogin(ctx context.Context, providerID string) error
	AuthAccounts(ctx context.Context, providerID string) ([]AuthAccount, error)
	AuthLogout(ctx context.Context, providerID string, credentialID int) error
}

// SessionReconciler re-reads a native session file and incremental entries
// after another client appended to it.
type SessionReconciler interface {
	SwitchSession(ctx context.Context, path string) error
	SessionEntries(ctx context.Context, since string) (protocol.SessionTree, error)
}

// SessionTreeReader is implemented by harnesses that expose session entries
// and tree navigation. `SessionEntries` may return a partial tree from `since`.
type SessionTreeReader interface {
	SessionEntries(ctx context.Context, since string) (protocol.SessionTree, error)
	SessionTree(ctx context.Context) (protocol.SessionTree, error)
	SessionBranch(ctx context.Context, entryID string) error
	SessionFork(ctx context.Context, entryID string) error
	SessionNavigate(ctx context.Context, entryID string, summarize bool, instructions string) error
	SessionLabel(ctx context.Context, entryID, label string) error
}

// HostToolResponder returns execution results for host-owned tools.
type HostToolResponder interface {
	RespondHostTool(ctx context.Context, cmd protocol.CommandHostToolResult) error
}

// HostURIResponder returns one host-owned URI result.
type HostURIResponder interface {
	RespondHostURI(ctx context.Context, cmd protocol.CommandHostUriResult) error
}

// PromptReplacer aborts the streaming turn and starts the prompt as its
// replacement.
type PromptReplacer interface {
	AbortAndPrompt(ctx context.Context, prompt protocol.CommandPrompt) error
}

// TodoSetter replaces the harness todo plan.
type TodoSetter interface {
	SetTodos(ctx context.Context, phases []protocol.TodoPhase) error
}

// ShellResult is one harness-owned shell run.
type ShellResult struct {
	Output     string
	ExitCode   *int
	Cancelled  bool
	Truncated  bool
	FullOutput *string
}

// ShellRunner runs a command in the harness shell so its context and
// transcript stay authoritative.
type ShellRunner interface {
	RunShell(ctx context.Context, command string, excludeFromContext bool, onDelta func(string)) (ShellResult, error)
	AbortShell(ctx context.Context) error
}

// SessionQuerier exposes advanced session reads and export/switch operations
// that are too varied for individual adapter interfaces.
type SessionQuerier interface {
	SessionQuery(ctx context.Context, cmd protocol.CommandSessionQuery) (map[string]interface{}, error)
}

// Compactor is implemented by harnesses that expose manual context compaction.
type Compactor interface {
	Compact(ctx context.Context, customInstructions string) error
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

// NativeSessionNamer is implemented by adapters that let the harness name and
// place its own native session file. Core starts a new session without a
// preassigned path and persists the path the harness reports, so the file has
// the same timestamp/id name a plain harness CLI would create.
type NativeSessionNamer interface {
	NativeSessionNames() bool
}

// NativeSessionReporter is implemented by processes that learn the harness's
// native session file after startup (for example from Pi's get_state). Core
// records the reported path so a later resume uses the real file.
type NativeSessionReporter interface {
	NativeSessionFile() string
}

// SessionNameReporter is implemented by processes that expose the harness's
// own session name. Core displays it instead of inventing a title.
type SessionNameReporter interface {
	SessionName() string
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

// Describe lists adapters that implement Descriptor, with their installed
// state. Check calls run outside the registry lock.
func (r *Registry) Describe(ctx context.Context) []Summary {
	r.mu.RLock()
	adapters := make(map[protocol.HarnessId]Adapter, len(r.adapters))
	for id, adapter := range r.adapters {
		adapters[id] = adapter
	}
	r.mu.RUnlock()

	ids := make([]protocol.HarnessId, 0, len(adapters))
	for id := range adapters {
		ids = append(ids, id)
	}
	sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })

	summaries := make([]Summary, 0, len(ids))
	for _, id := range ids {
		descriptor, ok := adapters[id].(Descriptor)
		if !ok {
			continue
		}
		installed, version := descriptor.Check(ctx)
		summaries = append(summaries, Summary{
			ID:        id,
			Name:      descriptor.Name(),
			Installed: installed,
			Version:   version,
		})
	}
	return summaries
}
