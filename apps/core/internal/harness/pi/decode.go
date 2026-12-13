package pi

import (
	"encoding/json"
	"time"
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
	case "thinking_level_changed":
		p.handleThinkingLevelChanged(frame)
	case "session_info_changed":
		p.handleSessionNameChanged(frame)
	case "queue_update":
		p.handleQueueUpdate(frame)
	case "bash_execution_update":
		p.handleBashExecutionUpdate(frame)
	case "extension_error":
		p.handleExtensionError(frame)
	case "auto_retry_start":
		p.handleAutoRetryStart(frame)
	case "auto_retry_end":
		p.handleAutoRetryEnd(frame)
	case "summarization_retry_scheduled", "summarization_retry_attempt_start", "summarization_retry_finished":
		p.handleCompactionRetry(frame)
	case "compaction_start", "auto_compaction_start", "manual_compaction_start":
		p.handleCompactionStart(frame)
	case "compaction_end", "auto_compaction_end", "manual_compaction_end":
		p.handleCompactionEnd(frame)
	default:
		// entry_appended and other extension-specific frames are dropped here;
		// none has a workspace event yet.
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

func rawString(raw json.RawMessage) string {
	if len(raw) == 0 {
		return ""
	}
	var value string
	if json.Unmarshal(raw, &value) != nil {
		return ""
	}
	return value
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
