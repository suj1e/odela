package pi

import (
	"encoding/json"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// handleFrame routes one decoded Pi frame. Raw frames never leave this method:
// every branch emits workspace events or nothing.
func (p *Process) handleFrame(frame *wireFrame) {
	switch frame.Type {
	case "response":
		p.handleResponse(frame)
	case "agent_start":
		// No workspace event; turn_start carries the turn boundary.
	case "turn_start":
		p.startTurn()
	case "message_start":
		p.handleMessageStart(frame)
	case "message_update":
		p.handleMessageUpdate(frame)
	case "message_end":
		p.handleMessageEnd(frame)
	case "turn_end":
		p.handleTurnEnd(frame)
	case "agent_end":
		p.handleAgentEnd(frame)
	case "agent_settled":
		p.handleSettled(frame)
	case "tool_execution_start":
		p.handleToolStart(frame)
	case "tool_execution_update":
		p.handleToolUpdate(frame)
	case "tool_execution_end":
		p.handleToolEnd(frame)
	case "extension_ui_request":
		p.handleUIRequest(frame)
	default:
		// setWidget, notify, setStatus, available_commands_update and every
		// other M1-irrelevant frame are dropped here.
	}
}

func (p *Process) handleResponse(frame *wireFrame) {
	switch frame.Command {
	case "get_state":
		p.applyState(frame.Data)
	case "prompt":
		if frame.Success {
			// {"disposition":"started"} only acknowledges receipt; turn.started
			// must come from Pi's own turn_start frame.
			return
		}
		turnID := p.currentTurnID()
		p.emitError(protocol.ErrorCodeInternal, frameError(frame.Error), false, turnID)
		p.settleFailedTurn("Pi rejected the prompt")
	default:
		// get_state/prompt are the only commands the adapter sends. Abort and
		// ui.response acknowledgements need no workspace event.
	}
}

func decodeMessage(raw json.RawMessage) (piMessage, bool) {
	if len(raw) == 0 {
		return piMessage{}, false
	}
	var message piMessage
	if err := json.Unmarshal(raw, &message); err != nil || message.Role == "" {
		return piMessage{}, false
	}
	return message, true
}

func decodeObject(raw json.RawMessage) *map[string]interface{} {
	if len(raw) == 0 {
		return nil
	}
	var value map[string]interface{}
	if err := json.Unmarshal(raw, &value); err != nil {
		return nil
	}
	return &value
}

func frameError(raw json.RawMessage) string {
	if len(raw) == 0 {
		return "unknown error"
	}
	var text string
	if json.Unmarshal(raw, &text) == nil && text != "" {
		return text
	}
	var payload struct {
		Message string `json:"message"`
		Code    string `json:"code"`
	}
	if json.Unmarshal(raw, &payload) == nil && payload.Message != "" {
		return payload.Message
	}
	return string(raw)
}

func unixMilli(value int64) time.Time {
	return time.UnixMilli(value).UTC()
}
