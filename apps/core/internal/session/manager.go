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

	subsMu  sync.Mutex
	allSubs map[uint64]chan protocol.Event
	nextSub uint64

	done      chan struct{}
	closeOnce sync.Once
	closing   atomic.Bool

	// pumpMu serializes pump registration with shutdown; pumps lets Close wait
	// for in-flight transcript writes instead of returning while a pump still
	// owns the state dir.
	pumpMu sync.Mutex
	pumps  sync.WaitGroup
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
		record.NativeSessionFile = nil
		if lookupErr == nil && adapter.Capabilities().Resume {
			if path := m.nativePath(adapter, record.Cwd, record.Id); path != "" {
				record.NativeSessionFile = &path
			}
		}
		record.Connected = false
		record.Blocked = nil
		record.Status = loadedStatus(record.Status)
		if lookupErr != nil {
			// No adapter can resume this record; it stays stored and visible.
			adapter = nil
		}
		live := newLive(record, adapter, m.persist)
		live.onEvent = m.broadcast
		m.sessions[record.Id] = live
	}
	return m, nil
}

// nativePath resolves an adapter-specific native path. Pi keeps sessions in
// its default cwd directory so a plain `pi -c` in the same cwd can resume
// them; other adapters keep the legacy state-dir path.
func (m *Manager) nativePath(adapter harness.Adapter, cwd, sessionID string) string {
	if provider, ok := adapter.(harness.NativeSessionPathProvider); ok {
		if path := provider.NativeSessionPath(cwd, sessionID); path != "" {
			return path
		}
	}
	if m.store == nil {
		return ""
	}
	return m.store.nativePath(sessionID)
}

// loadedStatus maps a persisted status onto a restart. finished results stay
// unread; anything that needed a live process becomes idle.
func loadedStatus(status protocol.SessionStatus) protocol.SessionStatus {
	switch status {
	case protocol.SessionStatusDone, protocol.SessionStatusError, protocol.SessionStatusIdle:
		return status
	default:
		return protocol.SessionStatusIdle
	}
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
		m.sessions[record.Id] = live
		if err := m.store.save(record); err != nil {
			return protocol.Session{}, err
		}
		_ = live.emitStatus(record)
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
		live.markFailed(err)
		return protocol.Session{}, err
	}
	return live.currentRecord(), nil
}

func (m *Manager) persist(record protocol.Session) {
	_ = m.store.save(record)
}

func (m *Manager) broadcast(event protocol.Event) {
	m.subsMu.Lock()
	defer m.subsMu.Unlock()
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
	m.subsMu.Lock()
	id := m.nextSub
	m.nextSub++
	m.allSubs[id] = ch
	m.subsMu.Unlock()

	var once sync.Once
	remove := func() {
		once.Do(func() {
			m.subsMu.Lock()
			if existing, ok := m.allSubs[id]; ok {
				delete(m.allSubs, id)
				close(existing)
			}
			m.subsMu.Unlock()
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
		if record.Archived != nil && *record.Archived {
			continue
		}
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

// Archive hides a session from the normal list while keeping its stored record
// and native session file.
func (m *Manager) Archive(sessionID string) error {
	live, err := m.live(sessionID)
	if err != nil {
		return err
	}
	live.mu.Lock()
	archived := true
	live.record.Archived = &archived
	process := live.process
	live.process = nil
	live.record.Connected = false
	live.record.Blocked = nil
	if live.record.Status != protocol.SessionStatusDone && live.record.Status != protocol.SessionStatusError {
		live.record.Status = protocol.SessionStatusIdle
	}
	record := live.record
	live.mu.Unlock()
	if process != nil {
		_ = process.Close(context.Background())
	}
	live.save(record)
	_ = live.emitStatus(record)
	return nil
}

// Delete stops a session and removes its stored record and native file.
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
	if err := m.store.delete(sessionID, native); err != nil {
		return err
	}
	live.emitDeleted(live.currentRecord())
	return nil
}

// SetApproval changes the approval policy. The live harness reads it when its process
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
		live.markFailed(err)
		return err
	}
	return nil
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

// Close stops all harness processes and persists the final records. It waits
// for event pumps to drain before their processes are closed.
func (m *Manager) Close() error {
	m.pumpMu.Lock()
	m.closing.Store(true)
	m.closeOnce.Do(func() { close(m.done) })
	m.pumpMu.Unlock()
	m.pumps.Wait()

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
		live.mu.Lock()
		live.process = nil
		live.mu.Unlock()
	}
	return nil
}
