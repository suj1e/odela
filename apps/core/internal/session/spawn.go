package session

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// ErrClosed is returned when work starts after the manager began shutting down.
var ErrClosed = errors.New("session: manager closed")

// newRecord reserves a session id, native file path and record.
func (m *Manager) newRecord(adapter harness.Adapter, cmd protocol.CommandSessionOpen) (protocol.Session, error) {
	id, err := newID()
	if err != nil {
		return protocol.Session{}, err
	}
	record := protocol.Session{
		Id:        id,
		HarnessId: cmd.HarnessId,
		Cwd:       cmd.Cwd,
		Status:    protocol.SessionStatusIdle,
		Connected: false,
		CreatedAt: time.Now().UTC(),
	}
	if cmd.Model != nil {
		record.Model = cmd.Model
	}
	if cmd.ApprovalMode != nil {
		record.ApprovalMode = cmd.ApprovalMode
	}
	if cmd.Title != nil {
		record.Title = cmd.Title
	}
	if cmd.SessionFile != nil && *cmd.SessionFile != "" {
		record.NativeSessionFile = cmd.SessionFile
	} else if adapter.Capabilities().Resume && !usesNativeSessionNames(adapter) {
		if path := m.store.nativePath(id); path != "" {
			record.NativeSessionFile = &path
		}
	}
	return record, nil
}

// spawn starts the harness process for live and pumps its events.
func (m *Manager) spawn(ctx context.Context, live *liveSession, approvalMode string) error {
	if live.adapter == nil {
		return fmt.Errorf("session: no adapter for %q", live.record.HarnessId)
	}
	input := harness.SpawnInput{
		SessionID:    live.record.Id,
		Cwd:          live.record.Cwd,
		ApprovalMode: approvalMode,
		HostTools:    hostToolDefinitions(),
	}
	if live.record.NativeSessionFile != nil {
		input.SessionFile = *live.record.NativeSessionFile
	}
	if live.record.Model != nil {
		input.Model = *live.record.Model
	}
	if input.ApprovalMode == "" && live.record.ApprovalMode != nil {
		input.ApprovalMode = *live.record.ApprovalMode
	}
	// A harness process outlives the request that started it; only explicit
	// Close or idle reclamation may stop it.
	lifetime := context.WithoutCancel(ctx)
	process, err := live.adapter.Spawn(lifetime, input)
	if err != nil {
		return err
	}
	if reporter, ok := process.(harness.NativeSessionReporter); ok {
		live.setNativeSessionFile(reporter.NativeSessionFile())
	}
	var history []protocol.Message
	if record := live.currentRecord(); record.NativeSessionFile != nil && nativeFileExists(*record.NativeSessionFile) {
		history, err = live.adapter.ReadTranscript(lifetime, record)
		if err != nil {
			_ = process.Close(context.Background())
			return err
		}
	}
	live.attach(process, history)
	live.refreshState(process)
	if !m.startPump(live, process) {
		_ = process.Close(context.Background())
		return ErrClosed
	}
	return nil
}

// startPump registers the pump before launching it. Add and Close's Wait are
// serialized by pumpMu, so no pump can start after Close has drained the group.
func (m *Manager) startPump(live *liveSession, process harness.Process) bool {
	m.pumpMu.Lock()
	if m.closing.Load() {
		m.pumpMu.Unlock()
		return false
	}
	m.pumps.Add(1)
	m.pumpMu.Unlock()
	go func() {
		defer m.pumps.Done()
		m.pump(live, process)
	}()
	return true
}

func (m *Manager) pump(live *liveSession, process harness.Process) {
	events := process.Events()
	for {
		select {
		case <-m.done:
			return
		case event, ok := <-events:
			if !ok {
				m.sessionEnded(live, process)
				return
			}
			live.refreshState(process)
			live.consume(event)
		}
	}
}

func (m *Manager) sessionEnded(live *liveSession, process harness.Process) {
	if m.closing.Load() {
		return
	}
	live.detachProcess(process)
}

func nativeFileExists(path string) bool {
	if path == "" {
		return false
	}
	_, err := os.Stat(path)
	return err == nil
}

func newID() (string, error) {
	var raw [12]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return "", err
	}
	return "s-" + hex.EncodeToString(raw[:]), nil
}
