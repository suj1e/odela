package session

import (
	"context"
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func (m *Manager) sessionTreeReader(live *liveSession) (harness.SessionTreeReader, error) {
	process := live.processInstance()
	if process == nil {
		return nil, ErrProcessGone
	}
	reader, ok := process.(harness.SessionTreeReader)
	if !ok {
		return nil, fmt.Errorf("session: session tree unsupported by harness")
	}
	return reader, nil
}

func (m *Manager) SessionEntries(ctx context.Context, cmd protocol.CommandSessionEntries) (map[string]interface{}, error) {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return nil, err
	}
	reader, err := m.sessionTreeReader(live)
	if err != nil {
		return nil, err
	}
	tree, err := reader.SessionEntries(ctx, derefString(cmd.Since))
	if err != nil {
		return nil, err
	}
	return map[string]interface{}{"entries": tree.Entries, "leafId": tree.LeafId}, nil
}

func (m *Manager) SessionTree(ctx context.Context, cmd protocol.CommandSessionTree) (map[string]interface{}, error) {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return nil, err
	}
	reader, err := m.sessionTreeReader(live)
	if err != nil {
		return nil, err
	}
	tree, err := reader.SessionTree(ctx)
	if err != nil {
		return nil, err
	}
	return map[string]interface{}{"entries": tree.Entries, "leafId": tree.LeafId}, nil
}

func (m *Manager) SessionBranch(ctx context.Context, cmd protocol.CommandSessionBranch) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	reader, err := m.sessionTreeReader(live)
	if err != nil {
		return err
	}
	return reader.SessionBranch(ctx, cmd.EntryId)
}

func (m *Manager) SessionFork(ctx context.Context, cmd protocol.CommandSessionFork) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	reader, err := m.sessionTreeReader(live)
	if err != nil {
		return err
	}
	if err := reader.SessionFork(ctx, derefString(cmd.EntryId)); err != nil {
		return err
	}
	// Pi moves to a new native file on fork. Persist the new identity now so a
	// later restart resumes the fork instead of the old branch.
	if reporter, ok := live.processInstance().(harness.NativeSessionReporter); ok {
		live.setNativeSessionFile(reporter.NativeSessionFile())
	}
	return nil
}

func (m *Manager) SessionNavigate(ctx context.Context, cmd protocol.CommandSessionNavigate) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	reader, err := m.sessionTreeReader(live)
	if err != nil {
		return err
	}
	return reader.SessionNavigate(ctx, cmd.EntryId, cmd.Summarize != nil && *cmd.Summarize, derefString(cmd.CustomInstructions))
}

func (m *Manager) SessionLabel(ctx context.Context, cmd protocol.CommandSessionLabel) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	reader, err := m.sessionTreeReader(live)
	if err != nil {
		return err
	}
	return reader.SessionLabel(ctx, cmd.EntryId, derefString(cmd.Label))
}
