package pi

import (
	"encoding/json"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// handleSessionControlResponse applies a confirmed runtime control. Pi returns
// no data for the boolean and queue-mode controls, so the requested value is
// taken from the tracked command and applied only after success. Cycle commands
// return their new model/level and may return null when there is nothing to
// cycle.
func (p *Process) handleSessionControlResponse(frame *wireFrame) {
	pending, tracked := p.takeCommand(frame.Id)
	if !frame.Success {
		if tracked && pending.value == string(protocol.SessionControlAbortRetry) {
			p.clearRetryAbort()
		}
		p.commandFailed(frame.Command, frame.Error)
		return
	}
	switch frame.Command {
	case "set_auto_compaction":
		if !tracked || pending.enabled == nil {
			return
		}
		p.mu.Lock()
		p.setAutoCompactionLocked(*pending.enabled)
		p.mu.Unlock()
	case "set_auto_retry":
		if !tracked || pending.enabled == nil {
			return
		}
		p.mu.Lock()
		p.setAutoRetryLocked(*pending.enabled)
		p.mu.Unlock()
	case "abort_retry":
		// The retry-abort flag is consumed by auto_retry_end; Pi has no
		// persistent state change for this command.
	case "set_steering_mode":
		if !tracked || pending.mode == nil {
			return
		}
		p.mu.Lock()
		p.setSteeringModeLocked(*pending.mode)
		p.mu.Unlock()
	case "set_follow_up_mode":
		if !tracked || pending.mode == nil {
			return
		}
		p.mu.Lock()
		p.setFollowUpModeLocked(*pending.mode)
		p.mu.Unlock()
	case "cycle_model":
		p.handleCycleModelResponse(frame)
	case "cycle_thinking_level":
		p.handleCycleThinkingResponse(frame)
	}
}

// cycleModelData is Pi's cycle_model payload. Pi returns null when only one
// model is available.
type cycleModelData struct {
	Model         *piModel `json:"model"`
	ThinkingLevel string   `json:"thinkingLevel"`
	IsScoped      bool     `json:"isScoped"`
}

func (p *Process) handleCycleModelResponse(frame *wireFrame) {
	var data cycleModelData
	if len(frame.Data) > 0 {
		if err := json.Unmarshal(frame.Data, &data); err != nil {
			p.emitError(protocol.ErrorCodeInternal, "pi: invalid cycle_model response", false, nil)
			return
		}
	}
	p.mu.Lock()
	modelChanged := false
	if data.Model != nil && data.Model.Id != "" {
		modelChanged = p.setModelLocked(data.Model.Id, data.Model.Provider)
	}
	thinkingChanged := false
	if data.ThinkingLevel != "" {
		thinkingChanged = p.setThinkingLocked(data.ThinkingLevel)
	}
	model := ""
	if p.state != nil && p.state.Model != nil {
		model = *p.state.Model
	}
	level := data.ThinkingLevel
	p.mu.Unlock()

	if !modelChanged && !thinkingChanged {
		return
	}
	var modelPtr, thinkingPtr *string
	if modelChanged {
		modelPtr = &model
	}
	if thinkingChanged {
		thinkingPtr = &level
	}
	p.emitSessionUpdated(modelPtr, thinkingPtr, nil)
}

func (p *Process) handleCycleThinkingResponse(frame *wireFrame) {
	var data struct {
		Level string `json:"level"`
	}
	if len(frame.Data) > 0 {
		if err := json.Unmarshal(frame.Data, &data); err != nil {
			p.emitError(protocol.ErrorCodeInternal, "pi: invalid cycle_thinking_level response", false, nil)
			return
		}
	}
	if data.Level == "" {
		return
	}
	p.mu.Lock()
	changed := p.setThinkingLocked(data.Level)
	p.mu.Unlock()
	if changed {
		level := data.Level
		p.emitSessionUpdated(nil, &level, nil)
	}
}

func (p *Process) setAutoCompactionLocked(enabled bool) {
	if p.state == nil {
		p.state = &protocol.SessionState{}
	}
	p.state.AutoCompactionEnabled = boolPointer(enabled)
}

func (p *Process) setAutoRetryLocked(enabled bool) {
	if p.state == nil {
		p.state = &protocol.SessionState{}
	}
	p.state.AutoRetryEnabled = boolPointer(enabled)
}

func (p *Process) setSteeringModeLocked(mode string) {
	if p.state == nil {
		p.state = &protocol.SessionState{}
	}
	p.state.SteeringMode = &mode
}

func (p *Process) setFollowUpModeLocked(mode string) {
	if p.state == nil {
		p.state = &protocol.SessionState{}
	}
	p.state.FollowUpMode = &mode
}

func (p *Process) clearRetryAbort() {
	p.mu.Lock()
	p.retryAbortRequested = false
	p.mu.Unlock()
}

// consumeRetryAbort reports and clears an explicit abort_retry request so the
// resulting "Retry cancelled" failure is not surfaced as a user error.
func (p *Process) consumeRetryAbort() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	requested := p.retryAbortRequested
	p.retryAbortRequested = false
	return requested
}

// retryCancelled reports whether Pi ended a retry because it was cancelled
// rather than because retries were exhausted.
func retryCancelled(message string) bool {
	return strings.EqualFold(strings.TrimSpace(message), "Retry cancelled")
}
