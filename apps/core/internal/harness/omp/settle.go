package omp

import (
	"encoding/json"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func (p *Process) handlePromptResult(frame *wireFrame) {
	if frame.AgentInvoked != nil && !*frame.AgentInvoked {
		// A builtin slash command can also finish through prompt_result.
		// It never started a turn, so no turn.settled follows.
		status := localCommandStatus(frame.Status)
		var message *string
		if status == protocol.CommandCompletionStatusError {
			failure := promptError(frame.Error)
			message = &failure.Message
		}
		p.completeCommand(frame.Id, status, message)
		return
	}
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

// localCommandStatus maps a local-only prompt_result status onto completion.
func localCommandStatus(status string) protocol.EventCommandCompletedStatus {
	switch status {
	case "", "completed":
		return protocol.CommandCompletionStatusCompleted
	case "aborted", "cancelled":
		return protocol.CommandCompletionStatusCancelled
	default:
		return protocol.CommandCompletionStatusError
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

func (p *Process) handleTurnEnd(frame *wireFrame) {
	if len(frame.Message) == 0 {
		return
	}
	var message omMessage
	if err := json.Unmarshal(frame.Message, &message); err != nil {
		return
	}
	p.mu.Lock()
	p.lastTurnStopReason = message.StopReason
	p.lastTurnError = message.ErrorMessage
	p.mu.Unlock()
}

// handleAgentEnd is the terminal signal for agent-invoked prompts in OMP 1.x.
// prompt_result is only guaranteed for local commands; session_settled is the
// older 19.0 compatibility signal. Keep all three paths deduplicated.
func (p *Process) handleAgentEnd(frame *wireFrame) {
	if frame.IsTerminal != nil && !*frame.IsTerminal {
		return
	}

	p.mu.Lock()
	turnID := p.turnID
	shouldSettleTurn := !p.turnSettled && turnID != ""
	p.turnSettled = true
	p.aborting = false
	pending := p.pending
	p.pending = make(map[string]protocol.UiRequest)
	if p.lastTurnStopReason == "" && len(frame.Messages) > 0 {
		var messages []omMessage
		if json.Unmarshal(frame.Messages, &messages) == nil {
			for index := len(messages) - 1; index >= 0; index-- {
				if messages[index].Role == "assistant" {
					p.lastTurnStopReason = messages[index].StopReason
					p.lastTurnError = messages[index].ErrorMessage
					break
				}
			}
		}
	}
	lastTurnError := p.lastTurnError
	status := turnSettledStatus(p.lastTurnStopReason, lastTurnError)
	p.lastStatus = string(status)
	shouldSettleSession := !p.settleEmitted
	if shouldSettleSession {
		p.settleEmitted = true
	}
	p.mu.Unlock()

	for requestID := range pending {
		p.emit(protocol.EventUiResolved{
			ProtocolVersion: protocol.V1,
			SessionId:       p.sessionID,
			RequestId:       requestID,
			Resolution:      protocol.UiResolutionCancelled,
			Type:            protocol.EventTypeUiResolved,
		})
	}
	if shouldSettleTurn {
		event := protocol.EventTurnSettled{
			ProtocolVersion: protocol.V1,
			SessionId:       p.sessionID,
			TurnId:          turnID,
			Status:          status,
			Type:            protocol.EventTypeTurnSettled,
		}
		if status == protocol.TurnStatusFailed {
			event.Error = turnError(lastTurnError)
		}
		p.emit(event)
	}
	if shouldSettleSession {
		p.emit(protocol.EventSessionSettled{
			ProtocolVersion: protocol.V1,
			SessionId:       p.sessionID,
			Reason:          settleReason(p.lastStatus),
			Type:            protocol.EventTypeSessionSettled,
		})
	}
}

func turnSettledStatus(stopReason, errorMessage string) protocol.EventTurnSettledStatus {
	switch stopReason {
	case "aborted":
		return protocol.TurnStatusAborted
	case "error":
		return protocol.TurnStatusFailed
	}
	if errorMessage != "" {
		return protocol.TurnStatusFailed
	}
	return protocol.TurnStatusCompleted
}

func turnError(message string) *protocol.Error {
	if message == "" {
		message = "OMP prompt failed"
	}
	return &protocol.Error{Code: protocol.ErrorCodeInternal, Message: message, Retryable: false}
}
