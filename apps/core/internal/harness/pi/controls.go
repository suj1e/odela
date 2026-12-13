package pi

import (
	"encoding/json"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// handleSessionControlResponse applies a confirmed runtime control. Pi
// returns no data for abort_retry; cycle_thinking_level returns the new level.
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
	case "abort_retry":
		// The retry-abort flag is consumed by auto_retry_end; Pi has no
		// persistent state change for this command.
	case "cycle_thinking_level":
		p.handleCycleThinkingResponse(frame)
	}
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
