package omp

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// handleFrame maps one OMP frame to zero or more workspace events. Frames with
// no M1 workspace equivalent (notices, widgets, command lists, ...) are
// filtered here so no harness-specific frame leaks upward.
func (p *Process) handleFrame(frame *wireFrame) {
	switch frame.Type {
	case "response":
		p.handleResponse(frame)
	case "turn_start":
		p.handleTurnStart()
	case "message_start":
		// Allocate the stable workspace id before deltas reference it.
		p.messageID(frame.MessageId)
	case "message_update":
		p.handleMessageUpdate(frame)
	case "message_end":
		p.handleMessageEnd(frame)
	case "tool_execution_start":
		p.handleToolStart(frame)
	case "tool_execution_update":
		p.handleToolUpdate(frame)
	case "tool_execution_end":
		p.handleToolEnd(frame)
	case "extension_ui_request":
		p.handleUIRequest(frame)
	case "prompt_result":
		p.handlePromptResult(frame)
	case "subagent_lifecycle", "subagent_progress", "subagent_event":
		p.handleSubagentFrame(frame)
	case "available_commands_update":
		p.emitCommands(frame.Commands)
	case "session_settled":
		p.handleSessionSettled()
	}
}

func (p *Process) handleTurnStart() {
	p.mu.Lock()
	if p.turnStarted {
		p.mu.Unlock()
		return
	}
	p.turnStarted = true
	turnID := p.turnID
	promptID := p.promptID
	p.mu.Unlock()

	if turnID == "" {
		return
	}
	event := protocol.EventTurnStarted{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		TurnId:          turnID,
		StartedAt:       time.Now().UTC(),
		Type:            protocol.EventTypeTurnStarted,
	}
	if promptID != "" {
		event.RequestId = &promptID
	}
	p.emit(event)
}

func (p *Process) handleResponse(frame *wireFrame) {
	if frame.Command == "predict_word" {
		p.finishPrediction(frame)
		return
	}
	if frame.Command == "get_subagent_messages" {
		p.finishSubagentMessages(frame)
		return
	}
	if frame.Command == "get_available_commands" {
		p.emitCommands(frame.Data)
		return
	}
	if !frame.Success {
		message := "OMP command failed"
		if len(frame.Error) > 0 {
			message = fmt.Sprintf("OMP command failed: %s", tail(string(frame.Error), 300))
		}
		p.emitError(protocol.ErrorCodeInternal, message, false)
		return
	}
	if frame.Command != "get_state" || len(frame.Data) == 0 {
		return
	}
	var state getStateData
	if err := json.Unmarshal(frame.Data, &state); err != nil {
		return
	}
	p.mu.Lock()
	p.state = state.toWorkspace()
	if state.Model != nil && state.Model.Provider != "" {
		p.modelProvider = state.Model.Provider
	}
	if state.SessionFile != "" {
		p.nativeFile = state.SessionFile
	}
	p.mu.Unlock()
}

func (d getStateData) toWorkspace() *protocol.SessionState {
	state := &protocol.SessionState{}
	if d.Model != nil && d.Model.Id != "" {
		model := d.Model.Id
		if d.Model.Provider != "" && !strings.Contains(model, "/") {
			model = d.Model.Provider + "/" + model
		}
		state.Model = &model
	}
	if d.ThinkingLevel != "" {
		level := d.ThinkingLevel
		state.ThinkingLevel = &level
	}
	if d.QueuedMessages != nil {
		queued := d.QueuedMessages
		state.QueuedMessages = &queued
	}
	if d.TodoPhases != nil {
		phases := append([]string(nil), d.TodoPhases...)
		state.TodoPhases = &phases
	}
	if d.ContextUsage != nil {
		state.ContextUsage = &struct {
			ContextWindow int     `json:"contextWindow"`
			Percent       float32 `json:"percent"`
			Tokens        int     `json:"tokens"`
		}{
			ContextWindow: d.ContextUsage.ContextWindow,
			Percent:       d.ContextUsage.Percent,
			Tokens:        d.ContextUsage.Tokens,
		}
	}
	return state
}

func (p *Process) handlePromptResult(frame *wireFrame) {
	p.mu.Lock()
	if frame.Id != "" && frame.Id == p.lastResultID {
		p.mu.Unlock()
		return
	}
	p.lastResultID = frame.Id
	turnID := p.turnID
	alreadySettled := p.turnSettled
	p.turnSettled = true
	status := promptStatus(frame.Status)
	p.lastStatus = frame.Status
	p.aborting = false
	pending := p.pending
	p.pending = make(map[string]protocol.UiRequest)
	p.mu.Unlock()

	// An aborted prompt may leave an unanswered dialog behind; fail closed.
	for requestID := range pending {
		p.emit(protocol.EventUiResolved{
			ProtocolVersion: protocol.V1,
			SessionId:       p.sessionID,
			RequestId:       requestID,
			Resolution:      protocol.UiResolutionCancelled,
			Type:            protocol.EventTypeUiResolved,
		})
	}
	if turnID == "" || alreadySettled {
		return
	}
	event := protocol.EventTurnSettled{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		TurnId:          turnID,
		Status:          status,
		Type:            protocol.EventTypeTurnSettled,
	}
	if status == protocol.TurnStatusFailed {
		event.Error = promptError(frame.Error)
	}
	p.emit(event)
}

func promptStatus(status string) protocol.EventTurnSettledStatus {
	switch status {
	case "completed":
		return protocol.TurnStatusCompleted
	case "aborted":
		return protocol.TurnStatusAborted
	default:
		return protocol.TurnStatusFailed
	}
}

func promptError(raw json.RawMessage) *protocol.Error {
	message := "OMP prompt failed"
	if len(raw) > 0 {
		var object struct {
			Message string `json:"message"`
			Code    string `json:"code"`
		}
		if json.Unmarshal(raw, &object) == nil && object.Message != "" {
			message = object.Message
		} else {
			message = tail(string(raw), 300)
		}
	}
	return &protocol.Error{Code: protocol.ErrorCodeInternal, Message: message, Retryable: false}
}

func (p *Process) handleSessionSettled() {
	p.mu.Lock()
	if p.settleEmitted {
		p.mu.Unlock()
		return
	}
	p.settleEmitted = true
	reason := settleReason(p.lastStatus)
	p.mu.Unlock()
	p.emit(protocol.EventSessionSettled{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Reason:          reason,
		Type:            protocol.EventTypeSessionSettled,
	})
}

func settleReason(status string) protocol.EventSessionSettledReason {
	switch status {
	case "aborted":
		return protocol.SettleReasonAborted
	case "failed", "error":
		return protocol.SettleReasonError
	default:
		return protocol.SettleReasonIdle
	}
}

func (p *Process) emitError(code protocol.ErrorCode, message string, retryable bool) {
	p.mu.Lock()
	turnID := p.turnID
	p.mu.Unlock()
	harnessID := string(protocol.HarnessIdOmp)
	sessionID := p.sessionID
	event := protocol.EventError{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Error: protocol.Error{
			Code:      code,
			Message:   message,
			Retryable: retryable,
			HarnessId: &harnessID,
			SessionId: &sessionID,
		},
		Type: protocol.EventTypeError,
	}
	if turnID != "" {
		event.TurnId = &turnID
	}
	p.emit(event)
}
