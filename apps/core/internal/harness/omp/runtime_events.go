package omp

import (
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// Background lifecycle frames
//
// OMP reports compaction, retries, model fallback, rule injection and todo
// reminders as stdout frames. The workspace contract has no event or state for
// any of them, so this file maps each frame onto the closest existing event or
// state and records the remaining gap:
//
//	auto_compaction_start     state.isCompacting = true; no workspace event
//	                          (gap: no compaction progress event)
//	auto_compaction_end       failure -> error, otherwise silent; state refresh
//	                          (gap: no compaction success/abort event)
//	auto_retry_start          retryable error with attempt/delay/error text
//	auto_retry_end            definitive failure -> error; success/abort silent
//	                          (gap: no retry success event)
//	retry_fallback_applied    command.output notice, the same channel info
//	                          notices use (gap: no fallback event)
//	retry_fallback_succeeded  session.updated model so the model chip follows
//	model_changed             get_state refresh -> session.updated on a diff
//	thinking_level_changed    session.updated thinkingLevel
//	ttsr_triggered            no event and no state (gap: rule injection is
//	                          context-only; a future rule event is needed)
//	todo_reminder             no event and no state (gap: no reminder event)
//	todo_auto_clear           get_state refresh only (gap: no todo event)

// handleAutoCompactionStart mirrors OMP's compaction flag into workspace state.
// The contract has no event announcing that compaction started.
func (p *Process) handleAutoCompactionStart(frame *wireFrame) {
	p.mu.Lock()
	if p.state == nil {
		p.state = &protocol.SessionState{}
	}
	p.state.IsCompacting = new(true)
	p.mu.Unlock()
	p.emitCompaction(frame, protocol.Started)
}

// handleAutoCompactionEnd reports only failures. A committed compaction has no
// workspace event; the state refresh updates context usage and isCompacting.
// A skipped compaction is benign, and an aborted one was a user action.
func (p *Process) handleAutoCompactionEnd(frame *wireFrame) {
	p.mu.Lock()
	if p.state != nil {
		p.state.IsCompacting = new(false)
	}
	p.mu.Unlock()
	p.emitCompaction(frame, protocol.Ended)

	skipped := frame.Skipped != nil && *frame.Skipped
	if message := strings.TrimSpace(frame.ErrorMessage); message != "" && !frame.Aborted && !skipped {
		detail := "OMP automatic compaction failed: " + message
		if frame.Action != "" {
			detail = "OMP automatic compaction (" + frame.Action + ") failed: " + message
		}
		p.emitError(protocol.ErrorCodeInternal, detail, false)
	}
	p.refreshState()
}

// handleAutoRetryStart surfaces the wait as a retryable error so the client can
// explain why the turn is paused. It does not set the turn error: a retry that
// succeeds must not fail the turn at settle time.
func (p *Process) handleAutoRetryStart(frame *wireFrame) {
	p.mu.Lock()
	p.retryActive = true
	// A new retry generation starts here; an abort request from an older
	// generation must not suppress this one's final failure.
	p.retryAbortRequested = false
	p.mu.Unlock()

	message := strings.TrimSpace(frame.ErrorMessage)
	if message == "" {
		message = "request failed"
	}
	detail := fmt.Sprintf("OMP retrying (attempt %d/%d after %dms): %s",
		frame.Attempt, frame.MaxAttempts, frame.DelayMs, message)
	p.emitError(protocol.ErrorCodeInternal, detail, true)
}

// handleAutoRetryEnd reports definitive failure only. A successful retry is
// carried by the retried message, and abort_retry is an explicit user action,
// so neither becomes an error.
func (p *Process) handleAutoRetryEnd(frame *wireFrame) {
	p.mu.Lock()
	p.retryActive = false
	aborted := p.retryAbortRequested
	p.retryAbortRequested = false
	p.mu.Unlock()

	if frame.Success {
		return
	}
	message := strings.TrimSpace(frame.FinalError)
	if aborted || retryCancelled(message) {
		return
	}
	if message == "" {
		message = "retries exhausted"
	}
	p.emitError(protocol.ErrorCodeInternal, "OMP retries exhausted: "+message, false)
}

// handleRetryFallbackApplied announces the degraded model on the text channel
// the workspace already uses for harness notices. It is not an error: the
// fallback is how OMP keeps the turn alive.
func (p *Process) handleRetryFallbackApplied(frame *wireFrame) {
	if frame.From == "" && frame.To == "" {
		return
	}
	var builder strings.Builder
	builder.WriteString("OMP retry fallback")
	if frame.Role != "" {
		builder.WriteString(" (" + frame.Role + ")")
	}
	builder.WriteString(": ")
	if frame.From == "" {
		builder.WriteString("(unknown)")
	} else {
		builder.WriteString(frame.From)
	}
	builder.WriteString(" -> ")
	if frame.To == "" {
		builder.WriteString("(unknown)")
	} else {
		builder.WriteString(frame.To)
	}
	if frame.Reason != "" {
		builder.WriteString(": " + frame.Reason)
	}
	p.emit(protocol.EventCommandOutput{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Text:            builder.String(),
		Type:            protocol.EventTypeCommandOutput,
	})
}

// handleRetryFallbackSucceeded publishes the model that actually served the
// retried request, so the composer's model chip follows the fallback.
func (p *Process) handleRetryFallbackSucceeded(frame *wireFrame) {
	if frame.Model == nil || frame.Model.Raw == "" {
		return
	}
	model := frame.Model.Raw
	p.mu.Lock()
	if p.state == nil {
		p.state = &protocol.SessionState{}
	}
	changed := p.state.Model == nil || *p.state.Model != model
	if changed {
		p.state.Model = &model
	}
	p.mu.Unlock()
	if !changed {
		return
	}
	p.emit(protocol.EventSessionUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Model:           &model,
		Type:            protocol.EventTypeSessionUpdated,
	})
}

// handleModelChanged has no payload by design; OMP asks the host to read
// get_state. The response emits session.updated only when the model really
// changed, so periodic refreshes stay quiet.
func (p *Process) handleModelChanged() {
	p.mu.Lock()
	p.modelRefreshPending = true
	p.mu.Unlock()
	p.refreshState()
}

// handleThinkingLevelChanged publishes the effective level. `configured` is
// the user's selector and `resolved` is what auto resolved to; the workspace
// thinking chip shows the effective level.
func (p *Process) handleThinkingLevelChanged(frame *wireFrame) {
	level := frame.ThinkingLevel
	if level == "" {
		level = frame.Resolved
	}
	if level == "" {
		// Only the selector changed; get_state is authoritative for the
		// effective level and will report it on the next refresh.
		if frame.Configured != "" {
			p.mu.Lock()
			p.configuredThinking = frame.Configured
			p.mu.Unlock()
		}
		return
	}

	p.mu.Lock()
	if frame.Configured != "" {
		p.configuredThinking = frame.Configured
	}
	if p.state == nil {
		p.state = &protocol.SessionState{}
	}
	changed := p.state.ThinkingLevel == nil || *p.state.ThinkingLevel != level
	p.state.ThinkingLevel = &level
	p.mu.Unlock()

	if !changed {
		return
	}
	p.emit(protocol.EventSessionUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		ThinkingLevel:   &level,
		Type:            protocol.EventTypeSessionUpdated,
	})
}

// handleTodoAutoClear drops OMP's todo phases. There is no todo workspace
// event, so the refresh is the only observable effect.
func (p *Process) handleTodoAutoClear() {
	p.mu.Lock()
	if p.state != nil {
		empty := []string{}
		p.state.TodoPhases = &empty
	}
	p.mu.Unlock()
	p.refreshState()
}

// retryCancelled reports whether OMP ended a retry because it was cancelled
// rather than because retries were exhausted.
func retryCancelled(message string) bool {
	return strings.EqualFold(strings.TrimSpace(message), "Retry cancelled")
}
