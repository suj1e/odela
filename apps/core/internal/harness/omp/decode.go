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
	case "command_output":
		p.handleCommandOutput(frame)
	case "session_info_update":
		p.handleSessionInfoUpdate(frame)
	case "config_update":
		p.handleConfigUpdate(frame)
	case "queue_update":
		p.handleQueueUpdate(frame)
	case "turn_start":
		p.handleTurnStart()
	case "turn_end":
		p.handleTurnEnd(frame)
	case "agent_end":
		p.handleAgentEnd(frame)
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
	case "host_uri_request":
		p.handleHostURIRequest(frame)
	case "host_uri_cancel":
		p.handleHostURICancel(frame)
	case "host_tool_call":
		p.handleHostToolRequest(frame)
	case "host_tool_cancel":
		p.handleHostToolCancel(frame)
	case "extension_error":
		p.handleExtensionError(frame)
	case "notice":
		p.handleNotice(frame)
	case "auto_compaction_start", "manual_compaction_start":
		p.handleAutoCompactionStart(frame)
	case "auto_compaction_end", "manual_compaction_end":
		p.handleAutoCompactionEnd(frame)
	case "auto_retry_start":
		p.handleAutoRetryStart(frame)
	case "auto_retry_end":
		p.handleAutoRetryEnd(frame)
	case "retry_fallback_applied":
		p.handleRetryFallbackApplied(frame)
	case "retry_fallback_succeeded":
		p.handleRetryFallbackSucceeded(frame)
	case "model_changed":
		p.handleModelChanged()
	case "thinking_level_changed":
		p.handleThinkingLevelChanged(frame)
	case "ttsr_triggered":
		// Documented gap: rule injection has no workspace event or state.
		// The frame is consumed so it never leaks upward as raw JSON.
	case "todo_reminder":
		// Documented gap: reminders have no workspace event or state.
	case "todo_auto_clear":
		p.handleTodoAutoClear()
	case "prompt_result":
		p.handlePromptResult(frame)
	case "btw_record":
		p.handleBtwRecord(frame)
	case "goal_updated":
		p.handleGoalUpdated(frame)
	case "btw_delta":
		p.handleBtwDelta(frame)
	case "subagent_lifecycle", "subagent_progress", "subagent_event":
		p.handleSubagentFrame(frame)
	case "available_commands_update":
		p.emitCommands(frame.Commands)
	case "rpc_frame_error":
		p.handleRPCFrameError(frame)
	case "session_settled":
		p.handleSessionSettled()
	}
}

func (p *Process) handleRPCFrameError(frame *wireFrame) {
	message := responseErrorMessage(frame.Error)
	if message == "" {
		message = "OMP could not encode an RPC frame"
	}
	if frame.OriginalType != "" {
		message += " (original frame: " + frame.OriginalType + ")"
	}
	p.emitError(protocol.ErrorCodeInternal, message, false)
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
	if frame.Command == "negotiate_protocol" {
		// v2 is optional. A rejected negotiation means this session stays on
		// v1; it is not a user-visible failure.
		return
	}
	if p.finishQueryResponse(frame) {
		return
	}
	if p.finishTreeResponse(frame) {
		return
	}
	if p.finishAuthResponse(frame) {
		return
	}
	if p.finishBtwResponse(frame) {
		return
	}
	if p.finishGoalResponse(frame) {
		return
	}
	if p.finishCompactResponse(frame) {
		return
	}
	if frame.Command == "predict_word" {
		p.finishPrediction(frame)
		return
	}
	if frame.Command == "get_subagent_messages" {
		p.finishSubagentMessages(frame)
		return
	}
	if frame.Command == "get_subagents" {
		p.finishSubagents(frame)
		return
	}
	if p.finishSubagentControl(frame) {
		return
	}
	if p.finishBashResponse(frame) {
		return
	}
	if p.finishAbortBashResponse(frame) {
		return
	}
	if frame.Command == "get_model_picker" {
		p.finishModelPicker(frame)
		return
	}
	if frame.Command == "get_available_commands" {
		p.emitCommands(frame.Data)
		return
	}
	if p.finishSetTodosResponse(frame) {
		return
	}
	if frame.Command == "remove_queued_message" {
		p.handleQueueRemoveResponse(frame)
		return
	}
	if frame.Command == "promote_queued_message" {
		p.handleQueuePromoteResponse(frame)
		return
	}
	if frame.Command == "prompt" {
		if !frame.Success {
			// A rejected prompt never starts a turn; core still needs a
			// terminal completion for the request id.
			p.handlePromptFailure(frame)
			return
		}
		// Local-only slash commands are acknowledged with agentInvoked:false
		// and start no turn; no prompt_result follows.
		p.handlePromptAck(frame)
		return
	}
	if frame.Command == "abort_retry" && !frame.Success {
		// A rejected abort_retry must not suppress the next real failure.
		p.mu.Lock()
		p.retryAbortRequested = false
		p.mu.Unlock()
	}
	if !frame.Success {
		message := "OMP command failed"
		if len(frame.Error) > 0 {
			message = fmt.Sprintf("OMP command failed: %s", tail(string(frame.Error), 300))
		}
		p.emitError(protocol.ErrorCodeInternal, message, false)
		return
	}
	p.finishGetStateResponse(frame)
}

// handlePromptAck settles prompts OMP answered locally. Only an explicit
// agentInvoked:false marks a local-only command; an older OMP that omits the
// field still answers normally and must keep its turn path.
func (p *Process) handlePromptAck(frame *wireFrame) {
	if len(frame.Data) == 0 {
		return
	}
	var ack struct {
		AgentInvoked *bool `json:"agentInvoked"`
	}
	if err := json.Unmarshal(frame.Data, &ack); err != nil || ack.AgentInvoked == nil || *ack.AgentInvoked {
		return
	}
	p.completeCommand(frame.Id, protocol.CommandCompletionStatusCompleted, nil)
}

// handlePromptFailure turns a rejected prompt response into a terminal
// command.completed so core does not keep the session running.
func (p *Process) handlePromptFailure(frame *wireFrame) {
	message := responseErrorMessage(frame.Error)
	if message == "" {
		message = "OMP prompt failed"
	}
	p.completeCommand(frame.Id, protocol.CommandCompletionStatusError, &message)
}

// completeCommand emits command.completed once per prompt id and clears the
// active prompt so a local-only or rejected command leaves no hanging state.
func (p *Process) completeCommand(requestID string, status protocol.EventCommandCompletedStatus, message *string) {
	p.mu.Lock()
	if requestID == "" {
		requestID = p.promptID
	}
	if requestID == "" {
		p.mu.Unlock()
		return
	}
	if _, done := p.localCompleted[requestID]; done {
		p.mu.Unlock()
		return
	}
	p.localCompleted[requestID] = struct{}{}
	if requestID == p.promptID {
		p.promptID = ""
		p.turnID = ""
		p.turnStarted = false
		p.turnSettled = true
		p.aborting = false
	}
	p.mu.Unlock()

	p.emit(protocol.EventCommandCompleted{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		RequestId:       requestID,
		Status:          status,
		Message:         message,
		Type:            protocol.EventTypeCommandCompleted,
	})
}

// responseErrorMessage extracts the displayable text from an OMP response
// error, which is usually a JSON string.
func responseErrorMessage(raw json.RawMessage) string {
	if len(raw) == 0 {
		return ""
	}
	var text string
	if json.Unmarshal(raw, &text) == nil && text != "" {
		return text
	}
	var object struct {
		Message string `json:"message"`
	}
	if json.Unmarshal(raw, &object) == nil && object.Message != "" {
		return object.Message
	}
	return tail(string(raw), 300)
}

// handleCommandOutput forwards builtin slash-command output. OMP's frame has
// no request id, so the active prompt supplies the correlation.
func (p *Process) handleCommandOutput(frame *wireFrame) {
	// OMP emits tool-registration chatter as command_output at startup. It is
	// session bootstrap, not a user-visible command result.
	if strings.HasPrefix(strings.TrimSpace(frame.Text), "toolCommands:") {
		return
	}
	p.mu.Lock()
	if p.contextQueryID != "" {
		p.contextQueryText += frame.Text
		p.mu.Unlock()
		return
	}
	promptID := p.promptID
	p.mu.Unlock()

	event := protocol.EventCommandOutput{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Text:            frame.Text,
		Type:            protocol.EventTypeCommandOutput,
	}
	if promptID != "" {
		event.RequestId = &promptID
	}
	p.emit(event)
}

// handleQueueUpdate forwards the displayable queue-chip text after any
// enqueue, removal, promotion or steering delivery.
func (p *Process) handleQueueUpdate(frame *wireFrame) {
	steering := append([]string{}, frame.Steering...)
	followUp := append([]string{}, frame.FollowUp...)

	p.mu.Lock()
	if p.state == nil {
		p.state = &protocol.SessionState{}
	}
	queued := map[string]interface{}{"steering": steering, "followUp": followUp}
	p.state.QueuedMessages = &queued
	p.mu.Unlock()

	p.emit(protocol.EventQueueUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Steering:        steering,
		FollowUp:        followUp,
		Type:            protocol.EventTypeQueueUpdated,
	})
}

// handleQueueRemoveResponse maps a rejected or unmatched removal onto a
// workspace error; a successful removal is already reflected by queue_update.
func (p *Process) handleQueueRemoveResponse(frame *wireFrame) {
	if !frame.Success {
		p.emitError(protocol.ErrorCodeInternal, queueFailureMessage("remove_queued_message", frame), false)
		return
	}
	if len(frame.Data) == 0 {
		return
	}
	var data struct {
		Removed bool `json:"removed"`
	}
	if err := json.Unmarshal(frame.Data, &data); err != nil {
		p.emitError(protocol.ErrorCodeInternal, "omp: decode remove_queued_message response: "+err.Error(), false)
		return
	}
	if !data.Removed {
		p.emitError(protocol.ErrorCodeNotFound, "omp: queued message was not found", false)
	}
}

// handleQueuePromoteResponse maps a rejected or unmatched promotion onto a
// workspace error; a successful promotion is already reflected by queue_update.
func (p *Process) handleQueuePromoteResponse(frame *wireFrame) {
	if !frame.Success {
		p.emitError(protocol.ErrorCodeInternal, queueFailureMessage("promote_queued_message", frame), false)
		return
	}
	if len(frame.Data) == 0 {
		return
	}
	var data struct {
		Promoted bool `json:"promoted"`
	}
	if err := json.Unmarshal(frame.Data, &data); err != nil {
		p.emitError(protocol.ErrorCodeInternal, "omp: decode promote_queued_message response: "+err.Error(), false)
		return
	}
	if !data.Promoted {
		p.emitError(protocol.ErrorCodeNotFound, "omp: queued follow-up was not found", false)
	}
}

func queueFailureMessage(command string, frame *wireFrame) string {
	message := responseErrorMessage(frame.Error)
	if message == "" {
		return "OMP " + command + " failed"
	}
	return "OMP " + command + " failed: " + message
}

// handleSessionInfoUpdate forwards title changes made by builtin slash
// commands. The workspace session id stays authoritative; OMP's native id is
// only used to identify the frame.
func (p *Process) handleSessionInfoUpdate(frame *wireFrame) {
	if frame.Title == "" {
		return
	}
	title := frame.Title
	p.emit(protocol.EventSessionUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Title:           &title,
		Type:            protocol.EventTypeSessionUpdated,
	})
}

// handleConfigUpdate forwards model and thinking changes made by builtin slash
// commands and mirrors them into the state later snapshots report.
func (p *Process) handleConfigUpdate(frame *wireFrame) {
	var model, thinking *string

	p.mu.Lock()
	if frame.Model != nil {
		if normalized := modelRef(frame.Model.Provider, frame.Model.Id); normalized != "" {
			model = &normalized
			if frame.Model.Provider != "" {
				p.modelProvider = frame.Model.Provider
			}
		}
	}
	if frame.ThinkingLevel != "" {
		level := frame.ThinkingLevel
		thinking = &level
	}
	if model != nil || thinking != nil {
		if p.state == nil {
			p.state = &protocol.SessionState{}
		}
		if model != nil {
			p.state.Model = model
		}
		if thinking != nil {
			p.state.ThinkingLevel = thinking
		}
	}
	p.mu.Unlock()

	if model == nil && thinking == nil {
		return
	}
	p.emit(protocol.EventSessionUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Model:           model,
		ThinkingLevel:   thinking,
		Type:            protocol.EventTypeSessionUpdated,
	})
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
