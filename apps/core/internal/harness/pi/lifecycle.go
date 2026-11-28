package pi

import (
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// The workspace contract has no notice or lifecycle event for extension
// failures, retries or compaction. These mappings use the existing error event
// conservatively: failures surface as errors, successful retries stay silent,
// and successful compaction only refreshes session state. No success event is
// invented where the contract has none.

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

// handleAutoRetryStart reports the attempt as a retryable error so the client
// can show why the turn is waiting. It deliberately does not set lastError:
// a retry that succeeds must not fail the turn at settle time.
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
	detail := fmt.Sprintf("Pi retrying (attempt %d/%d after %dms): %s",
		frame.Attempt, frame.MaxAttempts, frame.DelayMs, message)
	p.emitError(protocol.ErrorCodeInternal, detail, true, p.currentTurnID())
}

// handleAutoRetryEnd only reports definitive failure. A successful retry has
// no workspace event; the retried message and turn carry the real outcome.
// Cancelling the retry is also not a failure: abort_retry (or abort) is an
// explicit user action, so Pi's "Retry cancelled" final error stays silent.
func (p *Process) handleAutoRetryEnd(frame *wireFrame) {
	p.mu.Lock()
	p.retryActive = false
	p.mu.Unlock()
	aborted := p.consumeRetryAbort()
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
	p.emitError(protocol.ErrorCodeInternal, "Pi retries exhausted: "+message, false, p.currentTurnID())
}

// handleCompactionStart has no workspace event: compaction is routine and the
// contract has no status/notice surface for it. Documented contract gap.
func (p *Process) handleCompactionStart(frame *wireFrame) {}

// handleCompactionEnd reports only failures. Success and abort refresh state
// so context usage reflects the committed compaction without inventing a
// success event. Pi 1.6 names these frames compaction_start/compaction_end
// with a reason; older auto_/manual_ prefixes are accepted for compatibility.
func (p *Process) handleCompactionEnd(frame *wireFrame) {
	if message := strings.TrimSpace(frame.ErrorMessage); message != "" && !frame.Aborted {
		p.emitError(protocol.ErrorCodeInternal, message, false, p.currentTurnID())
	}
	p.refreshState()
}
