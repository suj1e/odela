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
	if !live.shouldQueuePrompt() {
		if err := m.reconcile(ctx, live); err != nil {
			return err
		}
	}
	if cmd.Replace != nil && *cmd.Replace {
		process := live.processInstance()
		if process == nil {
			return ErrProcessGone
		}
		replacer, ok := process.(harness.PromptReplacer)
		if !ok {
			return fmt.Errorf("session: prompt replacement unsupported by harness")
		}
		return replacer.AbortAndPrompt(ctx, cmd)
	}
	cmd.Type = protocol.CommandTypePrompt
	if live.processInstance() == nil {
		return ErrProcessGone
	}
	if live.shouldQueuePrompt() {
		if cmd.StreamingBehavior != nil && *cmd.StreamingBehavior == protocol.PromptStreamingBehaviorSteer {
			return live.send(ctx, commandOf(cmd))
		}
		live.enqueuePrompt(cmd)
		if !live.promptActive() {
			m.flushLocalQueue(live)
		}
		return nil
	}
	return live.send(ctx, commandOf(cmd))
}

// HostToolResult returns one host tool execution result to the live harness.
func (m *Manager) HostToolResult(ctx context.Context, cmd protocol.CommandHostToolResult) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	process := live.processInstance()
	if process == nil {
		return ErrProcessGone
	}
	responder, ok := process.(harness.HostToolResponder)
	if !ok {
		return fmt.Errorf("session: host tools unsupported by harness")
	}
	return responder.RespondHostTool(ctx, cmd)
}

// HostURIResult returns one host URI read/write result to the live harness.
func (m *Manager) HostURIResult(ctx context.Context, cmd protocol.CommandHostUriResult) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	process := live.processInstance()
	if process == nil {
		return ErrProcessGone
	}
	responder, ok := process.(harness.HostURIResponder)
	if !ok {
		return fmt.Errorf("session: host URI unsupported by harness")
	}
	return responder.RespondHostURI(ctx, cmd)
}

// SetTodos replaces the harness todo plan with the user's current plan.
func (m *Manager) SetTodos(ctx context.Context, cmd protocol.CommandSessionTodos) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	process := live.processInstance()
	if process == nil {
		return ErrProcessGone
	}
	setter, ok := process.(harness.TodoSetter)
	if !ok {
		return fmt.Errorf("session: todo write-back unsupported by harness")
	}
	return setter.SetTodos(ctx, cmd.Phases)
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

// Refresh reconciles a live session with its native file when idle and
// returns a fresh snapshot. During a turn it returns the current snapshot
// without switching; the next prompt or focus event can refresh again.
func (m *Manager) Refresh(ctx context.Context, sessionID string) (protocol.SessionSnapshot, error) {
	live, err := m.live(sessionID)
	if err != nil {
		return protocol.SessionSnapshot{}, err
	}
	if !live.turnActive() {
		if err := m.reconcile(ctx, live); err != nil {
			return protocol.SessionSnapshot{}, err
		}
	}
	return live.snapshot(), nil
}

// MarkSeen acknowledges a done or error result up to completionSeq.
func (m *Manager) MarkSeen(sessionID string, completionSeq int) error {
	live, err := m.live(sessionID)
	if err != nil {
		return err
	}
	return live.markSeen(completionSeq)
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
	_ = live.emitStatus(record)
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
	_ = live.emitStatus(record)
	return nil
}

// RemoveQueuedMessage removes one pending message. Core owns follow-ups that
// have not reached Pi yet; steering and external Pi queue entries still go to
// the harness.
func (m *Manager) RemoveQueuedMessage(ctx context.Context, cmd protocol.CommandQueueRemove) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	if cmd.Queue == protocol.QueueNameFollowUp {
		if _, ok := live.takeLocalFollowUp(cmd.Message); ok {
			live.emitQueueUpdated()
			return nil
		}
	}
	cmd.Type = protocol.CommandTypeQueueRemove
	return live.send(ctx, commandOf(cmd))
}

// PromoteQueuedMessage inserts one owned follow-up into the active turn. This
// is the GUI's real per-message "send now" action; Pi only handles the final
// steer prompt.
func (m *Manager) PromoteQueuedMessage(ctx context.Context, cmd protocol.CommandQueuePromote) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	pending, ok := live.takeLocalFollowUp(cmd.Message)
	if !ok {
		cmd.Type = protocol.CommandTypeQueuePromote
		return live.send(ctx, commandOf(cmd))
	}
	live.emitQueueUpdated()
	behavior := protocol.PromptStreamingBehaviorFollowUp
	if live.promptActive() {
		behavior = protocol.PromptStreamingBehaviorSteer
	}
	if err := live.sendQueuedPrompt(ctx, pending, &behavior); err != nil {
		live.restoreLocalPrompt(pending)
		return err
	}
	return nil
}

// ClearQueuedMessages clears core-owned pending prompts and asks the harness
// to clear any queue entries it still owns.
func (m *Manager) ClearQueuedMessages(ctx context.Context, cmd protocol.CommandQueueClear) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	live.mu.Lock()
	changed := len(live.localQueue) > 0 || len(live.piSteering) > 0 || len(live.piFollowUp) > 0
	live.localQueue = nil
	live.piSteering = nil
	live.piFollowUp = nil
	live.mu.Unlock()
	if changed {
		live.emitQueueUpdated()
	}
	cmd.Type = protocol.CommandTypeQueueClear
	if live.processInstance() == nil {
		return nil
	}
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

// SessionControl changes runtime modes such as queue scheduling, automatic
// retry/compaction, fast mode or model/thinking cycles.
func (m *Manager) SessionControl(ctx context.Context, cmd protocol.CommandSessionControl) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	cmd.Type = protocol.CommandTypeSessionControl
	return live.send(ctx, commandOf(cmd))
}

// SubagentControl cancels or steers a running subagent.
func (m *Manager) SubagentControl(ctx context.Context, cmd protocol.CommandSubagentControl) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	process := live.processInstance()
	if process == nil {
		return ErrProcessGone
	}
	controller, ok := process.(harness.SubagentController)
	if !ok {
		return fmt.Errorf("session: subagent control unsupported by harness")
	}
	return controller.ControlSubagent(ctx, cmd.SubagentId, string(cmd.Op), derefString(cmd.Message))
}

// SessionShell runs a command in the harness shell or aborts it.
func (m *Manager) SessionShell(ctx context.Context, cmd protocol.CommandSessionShell) (map[string]interface{}, error) {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return nil, err
	}
	process := live.processInstance()
	if process == nil {
		return nil, ErrProcessGone
	}
	runner, ok := process.(harness.ShellRunner)
	if !ok {
		return nil, fmt.Errorf("session: shell unsupported by harness")
	}
	switch cmd.Op {
	case protocol.SessionShellAbort:
		return nil, runner.AbortShell(ctx)
	case protocol.SessionShellRun:
		result, err := runner.RunShell(
			ctx,
			derefString(cmd.Command),
			cmd.ExcludeFromContext != nil && *cmd.ExcludeFromContext,
			func(delta string) {
				var event protocol.Event
				if err := event.FromEventShellUpdated(protocol.EventShellUpdated{
					ProtocolVersion: protocol.V1,
					SessionId:       cmd.SessionId,
					RequestId:       cmd.Id,
					Delta:           delta,
					Type:            protocol.EventTypeShellUpdated,
				}); err == nil {
					live.consume(event)
				}
			},
		)
		if err != nil {
			return nil, err
		}
		out := map[string]interface{}{
			"output": result.Output, "cancelled": result.Cancelled, "truncated": result.Truncated,
		}
		if result.ExitCode != nil {
			out["exitCode"] = *result.ExitCode
		}
		if result.FullOutput != nil {
			out["fullOutputPath"] = *result.FullOutput
		}
		return out, nil
	default:
		return nil, fmt.Errorf("session: unsupported shell op %q", cmd.Op)
	}
}

// SessionQuery reads advanced session data or performs an export/switch.
func (m *Manager) SessionQuery(ctx context.Context, cmd protocol.CommandSessionQuery) (map[string]interface{}, error) {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return nil, err
	}
	process := live.processInstance()
	if process == nil {
		return nil, ErrProcessGone
	}
	querier, ok := process.(harness.SessionQuerier)
	if !ok {
		return nil, fmt.Errorf("session: query unsupported by harness")
	}
	return querier.SessionQuery(ctx, cmd)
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
