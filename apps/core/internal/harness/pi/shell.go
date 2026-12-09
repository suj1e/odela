package pi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

// BashResult is Pi's RPC bash result. The adapter exposes it so workspace
// callers can render exit status, truncation and the full-output artifact.
type BashResult struct {
	Output         string  `json:"output"`
	ExitCode       *int    `json:"exitCode"`
	Cancelled      bool    `json:"cancelled"`
	Truncated      bool    `json:"truncated"`
	FullOutputPath *string `json:"fullOutputPath,omitempty"`
}

type bashCommandResult struct {
	Result BashResult
	Err    error
}

// bashCall correlates streamed bash_execution_update chunks with the command
// response. The response remains authoritative; deltas are a fallback for a
// response that omits output.
type bashCall struct {
	wait    chan bashCommandResult
	deltas  strings.Builder
	onDelta func(string)
}

type outBash struct {
	Type               string `json:"type"`
	Id                 string `json:"id"`
	Command            string `json:"command"`
	ExcludeFromContext bool   `json:"excludeFromContext,omitempty"`
}

type outAbortBash struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

var _ harness.ShellRunner = (*Process)(nil)

// Bash runs one command through Pi's RPC shell. Bash requests dispatch
// concurrently, so the response is correlated by id and may arrive after a
// later command's response.
func (p *Process) Bash(ctx context.Context, command string, excludeFromContext bool, onDelta func(string)) (BashResult, error) {
	id := p.newBashID()
	call := &bashCall{wait: make(chan bashCommandResult, 1), onDelta: onDelta}
	p.mu.Lock()
	if p.bashPending == nil {
		p.bashPending = make(map[string]*bashCall)
	}
	p.bashPending[id] = call
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.bashPending, id)
		p.mu.Unlock()
	}()

	if err := p.write(outBash{Type: "bash", Id: id, Command: command, ExcludeFromContext: excludeFromContext}); err != nil {
		return BashResult{}, err
	}
	select {
	case result := <-call.wait:
		return result.Result, result.Err
	case <-ctx.Done():
		return BashResult{}, ctx.Err()
	case <-p.done:
		return BashResult{}, errors.New("pi: process closed")
	}
}

// AbortBash stops the running RPC shell command.
func (p *Process) AbortBash(ctx context.Context) error {
	id := p.newAbortBashID()
	wait := make(chan error, 1)
	p.mu.Lock()
	if p.abortBashPending == nil {
		p.abortBashPending = make(map[string]chan error)
	}
	p.abortBashPending[id] = wait
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.abortBashPending, id)
		p.mu.Unlock()
	}()

	if err := p.write(outAbortBash{Type: "abort_bash", Id: id}); err != nil {
		return err
	}
	select {
	case err := <-wait:
		return err
	case <-ctx.Done():
		return ctx.Err()
	case <-p.done:
		return errors.New("pi: process closed")
	}
}

func (p *Process) newBashID() string {
	p.mu.Lock()
	p.bashSeq++
	seq := p.bashSeq
	p.mu.Unlock()
	return fmt.Sprintf("%s-bash-%d", p.runID, seq)
}

func (p *Process) newAbortBashID() string {
	p.mu.Lock()
	p.abortBashSeq++
	seq := p.abortBashSeq
	p.mu.Unlock()
	return fmt.Sprintf("%s-abort-bash-%d", p.runID, seq)
}

// handleBashExecutionUpdate appends streamed output to its command's call.
// Updates for commands started outside this adapter are ignored.
func (p *Process) handleBashExecutionUpdate(frame *wireFrame) {
	if frame.Id == "" || frame.Delta == "" {
		return
	}
	p.mu.Lock()
	call := p.bashPending[frame.Id]
	var onDelta func(string)
	if call != nil {
		call.deltas.WriteString(frame.Delta)
		onDelta = call.onDelta
	}
	p.mu.Unlock()
	if onDelta != nil {
		onDelta(frame.Delta)
	}
}

// finishBashResponse resolves one tracked bash command. It reports whether the
// frame belonged to the adapter so a shell response never falls through to the
// generic uncorrelated path.
func (p *Process) finishBashResponse(frame *wireFrame) bool {
	if frame.Command != "bash" {
		return false
	}
	p.mu.Lock()
	call, tracked := p.bashPending[frame.Id]
	if tracked {
		delete(p.bashPending, frame.Id)
	}
	// Read the builder under the same lock as the update handler so a late
	// delta cannot race the final response.
	deltas := ""
	if call != nil {
		deltas = call.deltas.String()
	}
	p.mu.Unlock()
	if !tracked {
		return true
	}
	if !frame.Success {
		call.wait <- bashCommandResult{Err: fmt.Errorf("pi: bash failed: %s", frameError(frame.Error))}
		return true
	}
	var result BashResult
	if len(frame.Data) > 0 {
		if err := json.Unmarshal(frame.Data, &result); err != nil {
			call.wait <- bashCommandResult{Err: fmt.Errorf("pi: decode bash response: %w", err)}
			return true
		}
	}
	if result.Output == "" && deltas != "" {
		result.Output = deltas
	}
	call.wait <- bashCommandResult{Result: result}
	return true
}

// failPendingShell releases shell callers when the frame loop stops. The
// process may still be Close-able, so waiters must not depend on p.done alone.
func (p *Process) failPendingShell() {
	p.mu.Lock()
	bash := p.bashPending
	abort := p.abortBashPending
	p.bashPending = make(map[string]*bashCall)
	p.abortBashPending = make(map[string]chan error)
	p.mu.Unlock()

	err := errors.New("pi: process ended before the shell command completed")
	for _, call := range bash {
		select {
		case call.wait <- bashCommandResult{Err: err}:
		default:
		}
	}
	for _, wait := range abort {
		select {
		case wait <- err:
		default:
		}
	}
}

// finishAbortBashResponse resolves one tracked abort_bash request.
func (p *Process) finishAbortBashResponse(frame *wireFrame) bool {
	if frame.Command != "abort_bash" {
		return false
	}
	p.mu.Lock()
	wait, tracked := p.abortBashPending[frame.Id]
	if tracked {
		delete(p.abortBashPending, frame.Id)
	}
	p.mu.Unlock()
	if !tracked {
		return true
	}
	if !frame.Success {
		wait <- fmt.Errorf("pi: abort_bash failed: %s", frameError(frame.Error))
		return true
	}
	wait <- nil
	return true
}

// RunShell adapts Pi's bash command to the workspace shell contract. Output is
// left intact because Pi has already recorded the command in the session
// context.
func (p *Process) RunShell(ctx context.Context, command string, excludeFromContext bool, onDelta func(string)) (harness.ShellResult, error) {
	result, err := p.Bash(ctx, command, excludeFromContext, onDelta)
	if err != nil {
		return harness.ShellResult{}, err
	}
	return harness.ShellResult{
		Output:     result.Output,
		ExitCode:   result.ExitCode,
		Cancelled:  result.Cancelled,
		Truncated:  result.Truncated,
		FullOutput: result.FullOutputPath,
	}, nil
}

// AbortShell adapts abort_bash.
func (p *Process) AbortShell(ctx context.Context) error { return p.AbortBash(ctx) }
