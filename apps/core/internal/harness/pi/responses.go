package pi

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// handleResponse correlates every outbound command Pi answers. Success updates
// live state; failure becomes a workspace error instead of disappearing.
func (p *Process) handleResponse(frame *wireFrame) {
	if p.finishQueryResponse(frame) {
		return
	}
	if p.finishActionResponse(frame) {
		return
	}
	if p.finishBashResponse(frame) {
		return
	}
	if p.finishAbortBashResponse(frame) {
		return
	}
	switch frame.Command {
	case "get_state":
		if !frame.Success {
			p.commandFailed("get_state", frame.Error)
			return
		}
		p.applyState(frame.Data)
		// A tracked get_state carries the fork barrier; untracked refreshes
		// simply return false.
		p.finishTreeResponse(frame)
	case "get_session_stats":
		if !frame.Success {
			p.commandFailed("get_session_stats", frame.Error)
			return
		}
		p.applySessionStats(frame.Data)
	case "get_commands":
		if !frame.Success {
			p.commandFailed("get_commands", frame.Error)
			return
		}
		p.emitCommands(frame.Data)
	case "get_available_models":
		p.finishModelPicker(frame)
	case "prompt":
		p.handlePromptResponse(frame)
	case "set_model":
		p.handleSetModelResponse(frame)
	case "set_thinking_level":
		p.handleSetThinkingResponse(frame)
	case "set_session_name":
		p.handleSetSessionNameResponse(frame)
	case "clear_queue":
		p.handleClearQueueResponse(frame)
	case "compact":
		p.finishCompactResponse(frame)
	case "set_auto_compaction", "set_auto_retry", "abort_retry",
		"set_steering_mode", "set_follow_up_mode",
		"cycle_model", "cycle_thinking_level":
		p.handleSessionControlResponse(frame)
	case "abort":
		if frame.Success {
			return
		}
		p.mu.Lock()
		p.aborting = false
		p.mu.Unlock()
		p.commandFailed("abort", frame.Error)
	case "get_entries", "get_tree", "fork", "clone":
		// Session tree reads and forks correlate by request id and return to
		// the waiting caller; there is no workspace event for them.
		p.finishTreeResponse(frame)
	default:
		// Pi can answer requests the adapter never sends; there is nothing to
		// correlate and no workspace event to emit.
	}
}

// handlePromptResponse maps Pi's disposition. started and queued wait for
// turn_start; handled means no agent turn exists, so the prompt completes as a
// local command. A rejected prompt never started a turn either.
func (p *Process) handlePromptResponse(frame *wireFrame) {
	if !frame.Success {
		p.failPrompt(frame.Id, frameError(frame.Error))
		return
	}
	var data struct {
		Disposition string `json:"disposition"`
	}
	if len(frame.Data) > 0 {
		_ = json.Unmarshal(frame.Data, &data)
	}
	if data.Disposition == "handled" {
		p.completeLocalPrompt(frame.Id)
	}
}

func (p *Process) completeLocalPrompt(requestID string) {
	p.mu.Lock()
	if requestID == "" {
		requestID = p.requestID
	}
	if requestID == "" {
		p.mu.Unlock()
		return
	}
	if p.pendingPromptID == requestID {
		p.pendingPromptID = ""
	} else if !p.turnActive && p.requestID == requestID {
		p.turnID = ""
		p.requestID = ""
		p.turnSettled = true
		p.aborting = false
	}
	p.mu.Unlock()
	p.emit(protocol.EventCommandCompleted{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		RequestId:       requestID,
		Status:          protocol.CommandCompletionStatusCompleted,
		Type:            protocol.EventTypeCommandCompleted,
	})
}

func (p *Process) failPrompt(requestID, message string) {
	p.mu.Lock()
	if requestID == "" {
		requestID = p.requestID
	}
	if p.pendingPromptID == requestID {
		p.pendingPromptID = ""
	}
	if !p.turnActive && p.requestID == requestID {
		p.turnID = ""
		p.requestID = ""
		p.turnSettled = true
	}
	p.aborting = false
	p.mu.Unlock()
	if requestID == "" {
		return
	}
	p.emitError(protocol.ErrorCodeInternal, "pi: prompt rejected: "+message, false, nil)
	p.emit(protocol.EventCommandCompleted{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		RequestId:       requestID,
		Status:          protocol.CommandCompletionStatusError,
		Message:         &message,
		Type:            protocol.EventTypeCommandCompleted,
	})
}

func (p *Process) handleSetModelResponse(frame *wireFrame) {
	pending, tracked := p.takeCommand(frame.Id)
	if !frame.Success {
		p.commandFailed("set_model", frame.Error)
		return
	}
	p.mu.Lock()
	changed := false
	var model piModel
	if len(frame.Data) > 0 && json.Unmarshal(frame.Data, &model) == nil && model.Id != "" {
		changed = p.setModelLocked(model.Id, model.Provider)
	} else if tracked && pending.kind == "model" {
		changed = p.setModelLocked(pending.value, "")
	}
	current := ""
	if p.state != nil && p.state.Model != nil {
		current = *p.state.Model
	}
	p.mu.Unlock()
	if changed {
		p.emitSessionUpdated(&current, nil, nil)
	}
}

func (p *Process) handleSetThinkingResponse(frame *wireFrame) {
	pending, tracked := p.takeCommand(frame.Id)
	if !frame.Success {
		p.commandFailed("set_thinking_level", frame.Error)
		return
	}
	if !tracked || pending.kind != "thinking" || pending.value == "" {
		return
	}
	p.mu.Lock()
	changed := p.setThinkingLocked(pending.value)
	p.mu.Unlock()
	if changed {
		level := pending.value
		p.emitSessionUpdated(nil, &level, nil)
	}
}

func (p *Process) handleSetSessionNameResponse(frame *wireFrame) {
	pending, tracked := p.takeCommand(frame.Id)
	if !frame.Success {
		p.commandFailed("set_session_name", frame.Error)
		return
	}
	if !tracked || pending.kind != "name" {
		return
	}
	p.mu.Lock()
	changed := p.setSessionNameLocked(pending.value)
	p.mu.Unlock()
	if changed {
		name := pending.value
		p.emitSessionUpdated(nil, nil, &name)
	}
}

// handleQueueUpdate mirrors Pi's pending steering/follow-up chip text. The
// frame carries plain strings, so queue editing done inside Pi (not only via
// workspace commands) reaches the UI too.
func (p *Process) handleQueueUpdate(frame *wireFrame) {
	p.emitQueueUpdate(frame.Steering, frame.FollowUp)
}

// handleClearQueueResponse maps clear_queue. Pi clears both queues even when
// the response carries the removed text; that text is informational, so the
// resulting queue is empty. The queue_update Pi emits alongside this response
// is deduplicated by setQueue.
func (p *Process) handleClearQueueResponse(frame *wireFrame) {
	if !frame.Success {
		p.commandFailed("clear_queue", frame.Error)
		return
	}
	p.emitQueueUpdate(nil, nil)
}

// emitQueueUpdate stores the queue snapshot and emits queue.updated when it
// differs from the last one. Deduplicating keeps the clear_queue response and
// its follow-up queue_update from producing two events.
func (p *Process) emitQueueUpdate(steering, followUp []string) {
	steering = append([]string{}, steering...)
	followUp = append([]string{}, followUp...)
	if !p.setQueue(steering, followUp) {
		return
	}
	p.emit(protocol.EventQueueUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Steering:        steering,
		FollowUp:        followUp,
		Type:            protocol.EventTypeQueueUpdated,
	})
}

// setQueue records the queue snapshot and reports whether it changed.
func (p *Process) setQueue(steering, followUp []string) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.state == nil {
		p.state = &protocol.SessionState{}
	}
	if current := p.state.QueuedMessages; current != nil {
		oldSteering, _ := (*current)["steering"].([]string)
		oldFollowUp, _ := (*current)["followUp"].([]string)
		if equalStrings(oldSteering, steering) && equalStrings(oldFollowUp, followUp) {
			return false
		}
	}
	queued := map[string]interface{}{"steering": steering, "followUp": followUp}
	p.state.QueuedMessages = &queued
	return true
}

func equalStrings(left, right []string) bool {
	if len(left) != len(right) {
		return false
	}
	for index := range left {
		if left[index] != right[index] {
			return false
		}
	}
	return true
}

// handleThinkingLevelChanged mirrors Pi's own level event, including changes
// made by cycle_thinking_level outside workspace commands.
func (p *Process) handleThinkingLevelChanged(frame *wireFrame) {
	level := strings.TrimSpace(frame.Level)
	if level == "" {
		return
	}
	p.mu.Lock()
	changed := p.setThinkingLocked(level)
	p.mu.Unlock()
	if changed {
		p.emitSessionUpdated(nil, &level, nil)
	}
}

func (p *Process) handleSessionNameChanged(frame *wireFrame) {
	name := frame.Name
	p.mu.Lock()
	changed := p.setSessionNameLocked(name)
	p.mu.Unlock()
	if changed {
		p.emitSessionUpdated(nil, nil, &name)
	}
}

func (p *Process) applySessionStats(raw json.RawMessage) {
	if len(raw) == 0 {
		return
	}
	var data sessionStatsData
	if json.Unmarshal(raw, &data) != nil {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if data.SessionFile != "" {
		p.nativeFile = data.SessionFile
	}
	if data.SessionId != "" {
		p.nativeID = data.SessionId
	}
	if usage := data.ContextUsage.toWorkspace(); usage != nil {
		if p.state == nil {
			p.state = &protocol.SessionState{}
		}
		p.state.ContextUsage = usage
	}
}

// setModelLocked stores provider/id and reports whether the visible model moved.
func (p *Process) setModelLocked(model, provider string) bool {
	model = strings.TrimSpace(model)
	if model == "" {
		return false
	}
	if provider != "" && !strings.Contains(model, "/") {
		model = provider + "/" + model
	}
	if p.state == nil {
		p.state = &protocol.SessionState{}
	}
	changed := p.state.Model == nil || *p.state.Model != model
	p.state.Model = &model
	return changed
}

func (p *Process) setThinkingLocked(level string) bool {
	level = strings.TrimSpace(level)
	if level == "" {
		return false
	}
	if p.state == nil {
		p.state = &protocol.SessionState{}
	}
	changed := p.state.ThinkingLevel == nil || *p.state.ThinkingLevel != level
	p.state.ThinkingLevel = &level
	return changed
}

func (p *Process) setSessionNameLocked(name string) bool {
	name = strings.TrimSpace(name)
	if name == "" || p.sessionName == name {
		return false
	}
	p.sessionName = name
	return true
}

func (p *Process) emitSessionUpdated(model, thinking, title *string) {
	if model == nil && thinking == nil && title == nil {
		return
	}
	p.emit(protocol.EventSessionUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Model:           model,
		ThinkingLevel:   thinking,
		Title:           title,
		Type:            protocol.EventTypeSessionUpdated,
	})
}

func (p *Process) commandFailed(command string, raw json.RawMessage) {
	message := fmt.Sprintf("pi: %s failed: %s", command, frameError(raw))
	p.emitError(protocol.ErrorCodeInternal, message, false, nil)
}
