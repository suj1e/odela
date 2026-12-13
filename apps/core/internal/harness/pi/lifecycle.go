package pi

import (
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// Pi retry and compaction frames are mapped to structured workspace events.
// Auto-retry state drives the composer retry bar; compaction retry progress is
// rendered by CompactionNotice. A successful retry still lets the retried
// message and turn carry the real outcome.

// handleExtensionError maps Pi's RPC-only extension_error frame to a workspace
// error. The extension path and hook are kept because they identify the broken
// extension; the turn is not failed by an extension error.
func (p *Process) handleExtensionError(frame *wireFrame) {
	message := "extension handler failed"
	if len(frame.Error) > 0 {
		if text := strings.TrimSpace(frameError(frame.Error)); text != "" {
			message = text
		}
	}
	var builder strings.Builder
	builder.WriteString("Pi extension error")
	if frame.ExtensionPath != "" {
		builder.WriteString(" in ")
		builder.WriteString(frame.ExtensionPath)
	}
	if frame.Event != "" {
		builder.WriteString(" during ")
		builder.WriteString(frame.Event)
	}
	builder.WriteString(": ")
	builder.WriteString(message)
	p.emitError(protocol.ErrorCodeInternal, builder.String(), false, p.currentTurnID())
}

// handleAutoRetryStart publishes structured retry state for the composer bar.
// It deliberately does not set lastError: a retry that succeeds must not fail
// the turn at settle time.
func (p *Process) handleAutoRetryStart(frame *wireFrame) {
	// A new retry generation starts here; an abort request from an older
	// generation must not suppress this one's final failure.
	p.mu.Lock()
	p.retryActive = true
	p.retryAbortRequested = false
	p.mu.Unlock()
	message := strings.TrimSpace(frame.ErrorMessage)
	if message == "" {
		message = "request failed"
	}
	p.emitRetry(protocol.RetryState{
		Active:      true,
		Status:      protocol.RetryStateStatusWaiting,
		Attempt:     intPtr(frame.Attempt),
		MaxAttempts: intPtr(frame.MaxAttempts),
		DelayMs:     intPtr(frame.DelayMs),
		Message:     stringPtr(message),
	})
}

// handleAutoRetryEnd clears the bar and reports a definitive failure. A
// successful retry is silent apart from the completed retry state; cancelling
// the retry is an explicit user action and is not a failure.
func (p *Process) handleAutoRetryEnd(frame *wireFrame) {
	p.mu.Lock()
	p.retryActive = false
	p.mu.Unlock()
	aborted := p.consumeRetryAbort()
	message := strings.TrimSpace(frame.FinalError)
	status := protocol.RetryStateStatusSucceeded
	var failure *string
	if !frame.Success {
		if aborted || retryCancelled(message) {
			status = protocol.RetryStateStatusCancelled
		} else {
			status = protocol.RetryStateStatusFailed
			if message == "" {
				message = "retries exhausted"
			}
			failure = stringPtr(message)
		}
	}
	p.emitRetry(protocol.RetryState{
		Active:      false,
		Status:      status,
		Attempt:     intPtr(frame.Attempt),
		MaxAttempts: intPtr(frame.MaxAttempts),
		DelayMs:     intPtr(frame.DelayMs),
		Error:       failure,
	})
	if failure != nil {
		p.emitError(protocol.ErrorCodeInternal, "Pi retries exhausted: "+*failure, false, p.currentTurnID())
	}
}

// handleCompactionRetry maps Pi's three summarization retry frames into one
// workspace event. The final compaction outcome still arrives through
// compaction_end and CompactionNotice.
func (p *Process) handleCompactionRetry(frame *wireFrame) {
	retry := protocol.CompactionRetry{}
	switch frame.Type {
	case "summarization_retry_scheduled":
		retry.Phase = protocol.Scheduled
		retry.Attempt = intPtr(frame.Attempt)
		retry.MaxAttempts = intPtr(frame.MaxAttempts)
		retry.DelayMs = intPtr(frame.DelayMs)
		retry.Message = stringPtr(strings.TrimSpace(frame.ErrorMessage))
	case "summarization_retry_attempt_start":
		retry.Phase = protocol.Attempt
		retry.Message = stringPtr(strings.TrimSpace(frame.Reason))
	case "summarization_retry_finished":
		retry.Phase = protocol.Finished
	}
	p.emit(protocol.EventCompactionRetry{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Retry:           retry,
		Type:            protocol.EventTypeCompactionRetry,
	})
}

func (p *Process) handleCompactionStart(frame *wireFrame) {
	p.emitCompaction(frame, protocol.Started)
}

// handleCompactionEnd reports only failures. Success and abort refresh state
// so context usage reflects the committed compaction without inventing a
// success event. Pi 1.6 names these frames compaction_start/compaction_end
// with a reason; older auto_/manual_ prefixes are accepted for compatibility.
func (p *Process) handleCompactionEnd(frame *wireFrame) {
	p.emitCompaction(frame, protocol.Ended)
	if message := strings.TrimSpace(frame.ErrorMessage); message != "" && !frame.Aborted {
		p.emitError(protocol.ErrorCodeInternal, message, false, p.currentTurnID())
	}
	p.refreshState()
}

func (p *Process) emitRetry(retry protocol.RetryState) {
	p.mu.Lock()
	if p.state == nil {
		p.state = &protocol.SessionState{}
	}
	copy := retry
	p.state.Retry = &copy
	p.mu.Unlock()
	p.emit(protocol.EventRetry{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Retry:           retry,
		Type:            protocol.EventTypeRetryUpdated,
	})
}
