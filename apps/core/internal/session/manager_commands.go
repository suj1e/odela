package session

import (
	"context"
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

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

// RemoveQueuedMessage removes one pending steering/follow-up message.
func (m *Manager) RemoveQueuedMessage(ctx context.Context, cmd protocol.CommandQueueRemove) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	cmd.Type = protocol.CommandTypeQueueRemove
	return live.send(ctx, commandOf(cmd))
}

// PromoteQueuedMessage moves one follow-up to the steering queue.
func (m *Manager) PromoteQueuedMessage(ctx context.Context, cmd protocol.CommandQueuePromote) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	cmd.Type = protocol.CommandTypeQueuePromote
	return live.send(ctx, commandOf(cmd))
}

// ClearQueuedMessages clears both pending queues.
func (m *Manager) ClearQueuedMessages(ctx context.Context, cmd protocol.CommandQueueClear) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	cmd.Type = protocol.CommandTypeQueueClear
	return live.send(ctx, commandOf(cmd))
}

// BtwAsk asks a side question through the live harness.
func (m *Manager) BtwAsk(ctx context.Context, cmd protocol.CommandBtwAsk) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	cmd.Type = protocol.CommandTypeBtwAsk
	return live.send(ctx, commandOf(cmd))
}

// BtwCancel cancels a running side question.
func (m *Manager) BtwCancel(ctx context.Context, cmd protocol.CommandBtwCancel) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	cmd.Type = protocol.CommandTypeBtwCancel
	return live.send(ctx, commandOf(cmd))
}

// BtwHistory reads this session's side-question history.
func (m *Manager) BtwHistory(ctx context.Context, cmd protocol.CommandBtwHistory) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	cmd.Type = protocol.CommandTypeBtwHistory
	return live.send(ctx, commandOf(cmd))
}

// Goal reads or changes the live goal.
func (m *Manager) Goal(ctx context.Context, cmd protocol.CommandGoal) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	cmd.Type = protocol.CommandTypeGoal
	return live.send(ctx, commandOf(cmd))
}

// Compact asks the live harness to compact its context.
func (m *Manager) Compact(ctx context.Context, cmd protocol.CommandSessionCompact) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	process := live.processInstance()
	if process == nil {
		return ErrProcessGone
	}
	compactor, ok := process.(harness.Compactor)
	if !ok {
		return fmt.Errorf("session: compaction unsupported by harness")
	}
	return compactor.Compact(ctx, derefString(cmd.CustomInstructions))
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
