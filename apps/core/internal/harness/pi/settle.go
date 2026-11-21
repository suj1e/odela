package pi

import (
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// handleSettled synthesizes the turn boundary Pi lacks (no prompt_result) and
// maps agent_settled to session.settled.
func (p *Process) handleSettled(frame *wireFrame) {
	p.mu.Lock()
	defer p.mu.Unlock()

	status := protocol.TurnStatusCompleted
	reason := protocol.SettleReasonIdle
	switch {
	case frame.Aborted || p.aborting || p.lastStop == "aborted":
		status = protocol.TurnStatusAborted
		reason = protocol.SettleReasonAborted
	case p.lastStop == "error":
		status = protocol.TurnStatusFailed
		reason = protocol.SettleReasonError
	}

	if p.turnID != "" && !p.turnSettled {
		settled := protocol.EventTurnSettled{
			ProtocolVersion: protocol.V1,
			SessionId:       p.sessionID,
			TurnId:          p.turnID,
			Status:          status,
			Type:            protocol.EventTypeTurnSettled,
		}
		if status == protocol.TurnStatusFailed {
			settled.Error = p.workspaceError(protocol.ErrorCodeInternal, p.errorMessage(), false)
		}
		p.emit(settled)
		p.turnSettled = true
	}
	p.emit(protocol.EventSessionSettled{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Reason:          reason,
		Type:            protocol.EventTypeSessionSettled,
	})
	p.turnActive = false
	p.turnSettled = true
	p.aborting = false
	p.assistantID = ""
}

// settleFailedTurn closes a turn Pi never started because it rejected prompt.
func (p *Process) settleFailedTurn(message string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if !p.turnActive || p.turnSettled {
		return
	}
	settled := protocol.EventTurnSettled{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		TurnId:          p.turnID,
		Status:          protocol.TurnStatusFailed,
		Error:           p.workspaceError(protocol.ErrorCodeInternal, message, false),
		Type:            protocol.EventTypeTurnSettled,
	}
	p.emit(settled)
	p.turnSettled = true
}

func (p *Process) errorMessage() string {
	if p.lastError != "" {
		return p.lastError
	}
	if p.lastStop == "error" {
		return "Pi reported an error"
	}
	return ""
}

func (p *Process) workspaceError(code protocol.ErrorCode, message string, retryable bool) *protocol.Error {
	harnessID := string(protocol.HarnessIdPi)
	sessionID := p.sessionID
	return &protocol.Error{
		Code:      code,
		Message:   message,
		Retryable: retryable,
		HarnessId: &harnessID,
		SessionId: &sessionID,
	}
}

func (p *Process) emitError(code protocol.ErrorCode, message string, retryable bool, turnID *string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	event := protocol.EventError{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Error:           *p.workspaceError(code, message, retryable),
		TurnId:          turnID,
		Type:            protocol.EventTypeError,
	}
	p.emit(event)
}

func (p *Process) emitErrorLocked(code protocol.ErrorCode, message string, retryable bool, turnID string) {
	event := protocol.EventError{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Error:           *p.workspaceError(code, message, retryable),
		Type:            protocol.EventTypeError,
	}
	if turnID != "" {
		event.TurnId = &turnID
	}
	p.emit(event)
}
