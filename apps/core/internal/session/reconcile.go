package session

import (
	"context"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// reconcile makes a resident harness process account for entries another
// client appended to the native session file. It is deliberately explicit:
// no watcher, polling or background sync.
func (m *Manager) reconcile(ctx context.Context, live *liveSession) error {
	live.reconcileMu.Lock()
	defer live.reconcileMu.Unlock()
	if live.turnActive() {
		return nil
	}
	process := live.processInstance()
	if process == nil {
		return ErrProcessGone
	}
	reconciler, ok := process.(harness.SessionReconciler)
	if !ok {
		return nil
	}
	record := live.currentRecord()
	path := ""
	if record.NativeSessionFile != nil {
		path = *record.NativeSessionFile
	}
	if path == "" {
		if reporter, ok := process.(harness.NativeSessionReporter); ok {
			path = reporter.NativeSessionFile()
		}
	}
	if path == "" {
		// A new session has no file until Pi starts its first turn.
		return nil
	}
	if !nativeFileExists(path) {
		// Pi creates the file on the first prompt. There is nothing external
		// to reconcile before that.
		return nil
	}
	if err := reconciler.SwitchSession(ctx, path); err != nil {
		return err
	}
	// switch_session refreshes Pi's get_state, so adopt a title renamed by
	// another Pi process before returning the snapshot.
	live.syncProcessInfo(process)
	tree, err := reconciler.SessionEntries(ctx, live.cursor())
	if err != nil {
		return err
	}
	if len(tree.Entries) > 0 {
		live.setCursor(tree.Entries[len(tree.Entries)-1].Id)
	}
	history, err := readAdapterHistory(ctx, live.adapter, live.currentRecord())
	if err != nil {
		return err
	}
	live.appendExternalMessages(history.Messages)
	live.mergeHistoryTools(history.Tools)
	live.mergeHistoryShells(history.Shells)
	return nil
}

// appendExternalMessages emits only messages absent from the live snapshot.
// The native file remains the source of truth; message ids keep the diff
// stable across rewrites of the resident process.
func (s *liveSession) appendExternalMessages(history []protocol.Message) {
	s.mu.Lock()
	known := make(map[string]struct{}, len(s.messages))
	for _, message := range s.messages {
		known[message.Id] = struct{}{}
	}
	var fresh []protocol.Message
	for _, message := range history {
		if _, ok := known[message.Id]; ok {
			continue
		}
		known[message.Id] = struct{}{}
		fresh = append(fresh, message)
	}
	s.mu.Unlock()
	for _, message := range fresh {
		var event protocol.Event
		if err := event.FromEventMessageCompleted(protocol.EventMessageCompleted{
			ProtocolVersion: protocol.V1,
			SessionId:       s.record.Id,
			Message:         message,
			Type:            protocol.EventTypeMessageCompleted,
		}); err != nil {
			continue
		}
		s.consume(event)
	}
}
