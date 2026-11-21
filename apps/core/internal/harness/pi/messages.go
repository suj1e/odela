package pi

import (
	"encoding/json"
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func (p *Process) startTurn() {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.turnActive {
		return
	}
	p.turnActive = true
	p.turnSettled = false
	requestID := p.requestID
	event := protocol.EventTurnStarted{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		TurnId:          p.turnID,
		StartedAt:       p.now().UTC(),
		Type:            protocol.EventTypeTurnStarted,
	}
	if requestID != "" {
		event.RequestId = new(requestID)
	}
	p.emit(event)
}

func (p *Process) handleMessageStart(frame *wireFrame) {
	message, ok := decodeMessage(frame.Message)
	if !ok || message.Role != "assistant" {
		return
	}
	p.mu.Lock()
	p.assistantID = p.allocateMessageID("assistant", message.Timestamp)
	p.mu.Unlock()
}

func (p *Process) handleMessageUpdate(frame *wireFrame) {
	if len(frame.AssistantMessageEvent) == 0 {
		return
	}
	var update piAssistantEvent
	if err := json.Unmarshal(frame.AssistantMessageEvent, &update); err != nil {
		return
	}
	var part protocol.EventMessageDeltaPart
	switch update.Type {
	case "thinking_delta":
		part = protocol.MessageDeltaPartThinking
	case "text_delta":
		part = protocol.MessageDeltaPartText
	default:
		// *_start, *_end and toolcall deltas have no workspace delta part.
		return
	}
	if update.Delta == "" {
		return
	}
	p.mu.Lock()
	p.ensureTurnLocked()
	messageID := p.assistantID
	if messageID == "" {
		messageID = p.allocateMessageID("assistant", p.now().UnixMilli())
		p.assistantID = messageID
	}
	turnID := p.turnID
	p.emit(protocol.EventMessageDelta{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		TurnId:          turnID,
		MessageId:       messageID,
		Part:            part,
		Delta:           update.Delta,
		Type:            protocol.EventTypeMessageDelta,
	})
	p.mu.Unlock()
}

func (p *Process) handleMessageEnd(frame *wireFrame) {
	message, ok := decodeMessage(frame.Message)
	if !ok {
		return
	}
	if message.Role == "system" || len(message.Sections) > 0 {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.ensureTurnLocked()
	if message.Role == "assistant" {
		p.lastStop = message.StopReason
	}
	id := p.assistantID
	if id == "" || message.Role != "assistant" {
		id = p.allocateMessageID(message.Role, message.Timestamp)
	}
	p.assistantID = ""
	p.completeMessageLocked(id, message)
	if message.Role == "assistant" && message.StopReason == "error" && !p.aborting && message.ErrorMessage != "" {
		p.lastError = message.ErrorMessage
		p.emitErrorLocked(protocol.ErrorCodeInternal, message.ErrorMessage, false, p.turnID)
	}
}

func (p *Process) handleTurnEnd(frame *wireFrame) {
	message, ok := decodeMessage(frame.Message)
	if !ok || message.Role != "assistant" {
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if message.StopReason != "" {
		p.lastStop = message.StopReason
	}
	if message.ErrorMessage != "" && message.StopReason == "error" && !p.aborting {
		p.lastError = message.ErrorMessage
	}
}

// handleAgentEnd inspects the terminal message list only for status, never for
// transcript output: Pi's agent_end repeats every message and injects a system
// message whose sections contain host paths.
func (p *Process) handleAgentEnd(frame *wireFrame) {
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, raw := range frame.Messages {
		message, ok := decodeMessage(raw)
		if !ok || message.Role != "assistant" {
			continue
		}
		if message.StopReason != "" {
			p.lastStop = message.StopReason
		}
		if message.StopReason == "error" && message.ErrorMessage != "" && !p.aborting {
			p.lastError = message.ErrorMessage
		}
	}
}

// completeMessageLocked emits an authoritative message and records it for the
// in-process transcript view.
func (p *Process) completeMessageLocked(id string, source piMessage) {
	var turnID *string
	if p.turnID != "" {
		turnID = new(p.turnID)
	}
	message, ok := workspaceMessage(p.sessionID, id, source, turnID)
	if !ok {
		return
	}
	if message.CreatedAt.IsZero() {
		message.CreatedAt = p.now().UTC()
	}
	p.transcript = append(p.transcript, message)
	p.emit(protocol.EventMessageCompleted{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Message:         message,
		Type:            protocol.EventTypeMessageCompleted,
	})
}

func (p *Process) allocateMessageID(role string, timestamp int64) string {
	if timestamp == 0 {
		timestamp = p.now().UnixMilli()
	}
	key := fmt.Sprintf("%s-%d", role, timestamp)
	ordinal := p.messageIDs[key]
	p.messageIDs[key] = ordinal + 1
	return messageID(role, timestamp, ordinal)
}

// ensureTurnLocked creates the workspace turn if Pi streamed without a
// turn_start frame. Callers must hold p.mu.
func (p *Process) ensureTurnLocked() {
	if p.turnID == "" {
		p.turnCount++
		p.turnID = fmt.Sprintf("turn-%s-%d", p.runID, p.turnCount)
	}
	if p.turnActive {
		return
	}
	p.turnActive = true
	p.turnSettled = false
	event := protocol.EventTurnStarted{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		TurnId:          p.turnID,
		StartedAt:       p.now().UTC(),
		Type:            protocol.EventTypeTurnStarted,
	}
	if p.requestID != "" {
		event.RequestId = new(p.requestID)
	}
	p.emit(event)
}

func (p *Process) currentTurnID() *string {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.turnID == "" {
		return nil
	}
	return new(p.turnID)
}
