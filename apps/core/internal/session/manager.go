// Package session owns session records, the harness process pump, monotonic
// event sequencing, snapshots and restart/resume bookkeeping.
package session

import (
	"context"
	"fmt"
	"sort"
	"sync"
	"sync/atomic"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// Options configures a Manager. StateDir empty keeps records in memory only.
type Options struct {
	StateDir string
}

// Manager owns every session and its harness processes.
type Manager struct {
	registry *harness.Registry
	store    *store

	mu       sync.Mutex
	sessions map[string]*liveSession
	allSubs  map[uint64]chan protocol.Event
	nextSub  uint64

	done      chan struct{}
	closeOnce sync.Once
	closing   atomic.Bool
}

// NewManager loads persisted records and returns a ready manager.
func NewManager(registry *harness.Registry, opts Options) (*Manager, error) {
	if registry == nil {
		return nil, fmt.Errorf("session: nil registry")
	}
	store, err := newStore(opts.StateDir)
	if err != nil {
		return nil, err
	}
	m := &Manager{
		registry: registry,
		store:    store,
		sessions: make(map[string]*liveSession),
		allSubs:  make(map[uint64]chan protocol.Event),
		done:     make(chan struct{}),
	}
	records, err := store.load()
	if err != nil {
		return nil, err
	}
	for _, record := range records {
		adapter, lookupErr := registry.Lookup(record.HarnessId)
		if lookupErr != nil {
			record.Status = protocol.SessionStatusFailed
			adapter = nil
		} else {
			// No harness process survives a core restart; the next open resumes.
			record.Status = protocol.SessionStatusDisconnected
		}
		live := newLive(record, adapter, m.persist)
		live.onEvent = m.broadcast
		live.persistTranscript = m.transcriptPersister(record.Id)
		if cache, ok, err := store.loadTranscript(record.Id); err != nil {
			return nil, err
		} else if ok {
			live.restore(cache)
		}
		m.sessions[record.Id] = live
	}
	return m, nil
}

// Open starts a new session or resumes one identified by SessionFile.
func (m *Manager) Open(ctx context.Context, cmd protocol.CommandSessionOpen) (protocol.Session, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	adapter, err := m.registry.Lookup(cmd.HarnessId)
	if err != nil {
		return protocol.Session{}, err
	}

	var live *liveSession
	if cmd.SessionFile != nil && *cmd.SessionFile != "" {
		for _, candidate := range m.sessions {
			path := candidate.record.NativeSessionFile
			if path != nil && *path == *cmd.SessionFile {
				live = candidate
				break
			}
		}
	}

	if live == nil {
		record, err := m.newRecord(adapter, cmd)
		if err != nil {
			return protocol.Session{}, err
		}
		live = newLive(record, adapter, m.persist)
		live.onEvent = m.broadcast
		live.persistTranscript = m.transcriptPersister(record.Id)
		m.sessions[record.Id] = live
		if err := m.store.save(record); err != nil {
			return protocol.Session{}, err
		}
	} else {
		live.adapter = adapter
	}

	if live.processInstance() != nil {
		return live.currentRecord(), nil
	}
	approvalMode := ""
	if cmd.ApprovalMode != nil {
		approvalMode = *cmd.ApprovalMode
	}
	if err := m.spawn(ctx, live, approvalMode); err != nil {
		live.markFailed()
		return protocol.Session{}, err
	}
	return live.currentRecord(), nil
}

func (m *Manager) persist(record protocol.Session) {
	_ = m.store.save(record)
}

// transcriptPersister writes the derived cache beside the session record.
func (m *Manager) transcriptPersister(sessionID string) func(transcriptCache) {
	return func(cache transcriptCache) {
		_ = m.store.saveTranscript(sessionID, cache)
	}
}

func (m *Manager) broadcast(event protocol.Event) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for id, ch := range m.allSubs {
		select {
		case ch <- event:
		default:
			close(ch)
			delete(m.allSubs, id)
		}
	}
}

// Subscribe events from one session, replaying everything after fromSeq.
func (m *Manager) Subscribe(sessionID string, fromSeq int) (<-chan protocol.Event, func(), error) {
	m.mu.Lock()
	live, ok := m.sessions[sessionID]
	m.mu.Unlock()
	if !ok {
		return nil, nil, fmt.Errorf("%w: %q", ErrSessionNotFound, sessionID)
	}
	ch, cancel := live.subscribe(fromSeq)
	return ch, cancel, nil
}

// SubscribeEvents streams every session event to a transport client.
func (m *Manager) SubscribeEvents(ctx context.Context) (<-chan protocol.Event, func()) {
	ch := make(chan protocol.Event, 256)
	m.mu.Lock()
	id := m.nextSub
	m.nextSub++
	m.allSubs[id] = ch
	m.mu.Unlock()

	var once sync.Once
	remove := func() {
		once.Do(func() {
			m.mu.Lock()
			if existing, ok := m.allSubs[id]; ok {
				delete(m.allSubs, id)
				close(existing)
			}
			m.mu.Unlock()
		})
	}
	go func() {
		select {
		case <-ctx.Done():
		case <-m.done:
		}
		remove()
	}()
	return ch, remove
}

// Snapshot returns the complete current state of one session.
func (m *Manager) Snapshot(sessionID string) (protocol.SessionSnapshot, bool) {
	m.mu.Lock()
	live, ok := m.sessions[sessionID]
	m.mu.Unlock()
	if !ok {
		return protocol.SessionSnapshot{}, false
	}
	return live.snapshot(), true
}

// List returns session records, optionally filtered by working directory.
func (m *Manager) List(cwd *string) []protocol.Session {
	m.mu.Lock()
	liveSessions := make([]*liveSession, 0, len(m.sessions))
	for _, live := range m.sessions {
		liveSessions = append(liveSessions, live)
	}
	m.mu.Unlock()

	records := make([]protocol.Session, 0, len(liveSessions))
	for _, live := range liveSessions {
		record := live.currentRecord()
		if cwd != nil && record.Cwd != *cwd {
			continue
		}
		records = append(records, record)
	}
	sort.Slice(records, func(i, j int) bool {
		if records[i].CreatedAt.Equal(records[j].CreatedAt) {
			return records[i].Id < records[j].Id
		}
		return records[i].CreatedAt.Before(records[j].CreatedAt)
	})
	return records
}

// Prompt delivers a prompt to the session's harness process.
func (m *Manager) Prompt(ctx context.Context, cmd protocol.CommandPrompt) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	cmd.Type = protocol.CommandTypePrompt
	return live.send(ctx, commandOf(cmd))
}

// Abort cancels the active turn.
func (m *Manager) Abort(ctx context.Context, cmd protocol.CommandAbort) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	cmd.Type = protocol.CommandTypeAbort
	return live.send(ctx, commandOf(cmd))
}

// Respond answers a pending UI request.
func (m *Manager) Respond(ctx context.Context, cmd protocol.CommandUiResponse) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	cmd.Type = protocol.CommandTypeUiResponse
	return live.send(ctx, commandOf(cmd))
}

// PredictWord asks the live harness for a next-word suffix.
func (m *Manager) PredictWord(ctx context.Context, cmd protocol.CommandPredictWord) (string, error) {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return "", err
	}
	process := live.processInstance()
	if process == nil {
		return "", ErrProcessGone
	}
	predictor, ok := process.(harness.WordPredictor)
	if !ok {
		return "", fmt.Errorf("session: word prediction unsupported by harness")
	}
	return predictor.PredictWord(ctx, cmd.Text, cmd.Cursor)
}

// SubagentMessages reads one child transcript through the live harness.
func (m *Manager) SubagentMessages(ctx context.Context, cmd protocol.CommandSubagentMessages) ([]protocol.Message, int, error) {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return nil, 0, err
	}
	process := live.processInstance()
	if process == nil {
		return nil, 0, ErrProcessGone
	}
	reader, ok := process.(harness.SubagentReader)
	if !ok {
		return nil, 0, fmt.Errorf("session: subagent transcripts unsupported by harness")
	}
	return reader.SubagentMessages(ctx, cmd.SubagentId, derefString(cmd.SessionFile), derefInt(cmd.FromByte))
}

func derefString(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

func derefInt(value *int) int {
	if value == nil {
		return 0
	}
	return *value
}

// Delete stops a session and removes its stored record and transcripts.
func (m *Manager) Delete(ctx context.Context, sessionID string) error {
	m.mu.Lock()
	live, ok := m.sessions[sessionID]
	if ok {
		delete(m.sessions, sessionID)
	}
	m.mu.Unlock()
	if !ok {
		return ErrSessionNotFound
	}
	live.mu.Lock()
	live.deleted = true
	live.persistTranscript = nil
	live.persist = nil
	native := ""
	if live.record.NativeSessionFile != nil {
		native = *live.record.NativeSessionFile
	}
	process := live.process
	live.process = nil
	live.mu.Unlock()
	if process != nil {
		_ = process.Close(ctx)
	}
	return m.store.delete(sessionID, native)
}

// SetApproval changes the approval policy. OMP reads it when its process
// starts, so an already-running process is replaced with a resumed one.
func (m *Manager) SetApproval(ctx context.Context, cmd protocol.CommandSessionApproval) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	live.mu.Lock()
	mode := cmd.Mode
	live.record.ApprovalMode = &mode
	record := live.record
	old := live.process
	live.process = nil
	live.mu.Unlock()
	live.save(record)
	if old != nil {
		_ = old.Close(ctx)
	}
	if err := m.spawn(ctx, live, mode); err != nil {
		live.markFailed()
		return err
	}
	return nil
}

// Rename sets a session display title and forwards it to the harness.
func (m *Manager) Rename(ctx context.Context, cmd protocol.CommandSessionRename) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	cmd.Type = protocol.CommandTypeSessionRename
	if err := live.send(ctx, commandOf(cmd)); err != nil {
		return err
	}
	live.mu.Lock()
	title := cmd.Title
	live.record.Title = &title
	record := live.record
	live.mu.Unlock()
	live.save(record)
	return nil
}

// SetModel records the selected model and forwards it to the harness.
func (m *Manager) SetModel(ctx context.Context, cmd protocol.CommandModelSet) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	cmd.Type = protocol.CommandTypeModelSet
	if err := live.send(ctx, commandOf(cmd)); err != nil {
		return err
	}
	live.mu.Lock()
	model := cmd.Model
	live.record.Model = &model
	record := live.record
	live.mu.Unlock()
	live.save(record)
	return nil
}

// SetThinking forwards the selected thinking level to the harness.
func (m *Manager) SetThinking(ctx context.Context, cmd protocol.CommandThinkingSet) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	cmd.Type = protocol.CommandTypeThinkingSet
	return live.send(ctx, commandOf(cmd))
}

func (m *Manager) live(sessionID string) (*liveSession, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	live, ok := m.sessions[sessionID]
	if !ok {
		return nil, fmt.Errorf("%w: %q", ErrSessionNotFound, sessionID)
	}
	return live, nil
}

// Close stops all harness processes and persists the final records.
func (m *Manager) Close() error {
	m.closing.Store(true)
	m.closeOnce.Do(func() { close(m.done) })
	m.mu.Lock()
	sessions := make([]*liveSession, 0, len(m.sessions))
	for _, live := range m.sessions {
		sessions = append(sessions, live)
	}
	m.mu.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	for _, live := range sessions {
		if process := live.processInstance(); process != nil {
			live.refreshState(process)
			_ = process.Close(ctx)
		}
		live.mu.Lock()
		record := live.record
		live.mu.Unlock()
		live.save(record)
		live.persistCache()
		live.mu.Lock()
		live.process = nil
		live.mu.Unlock()
	}
	return nil
}
