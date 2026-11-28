package omp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

// BashResult is OMP's RPC bash result. The adapter exposes it for a host
// terminal surface; OMP's own context and transcript remain authoritative.
type BashResult struct {
	Output      string  `json:"output"`
	Truncated   bool    `json:"truncated"`
	TotalLines  int     `json:"totalLines"`
	TotalBytes  int     `json:"totalBytes"`
	OutputLines int     `json:"outputLines"`
	OutputBytes int     `json:"outputBytes"`
	ArtifactId  *string `json:"artifactId,omitempty"`
	ExitCode    *int    `json:"exitCode,omitempty"`
	Cancelled   bool    `json:"cancelled"`
	TimedOut    *bool   `json:"timedOut,omitempty"`
	WorkingDir  *string `json:"workingDir,omitempty"`
	MovedCwd    bool    `json:"movedCwd,omitempty"`
	Errexit     bool    `json:"errexit,omitempty"`
}

type bashCommandResult struct {
	Result BashResult
	Err    error
}

// Bash runs one shell command through OMP's RPC shell. OMP dispatches bash
// concurrently, so the response is correlated by id and may arrive after a
// later command's response.
func (p *Process) Bash(ctx context.Context, command string) (BashResult, error) {
	id := "bash-" + newRunID()
	wait := make(chan bashCommandResult, 1)
	p.mu.Lock()
	if p.bashPending == nil {
		p.bashPending = make(map[string]chan bashCommandResult)
	}
	p.bashPending[id] = wait
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.bashPending, id)
		p.mu.Unlock()
	}()
	if err := p.write(outBash{Type: "bash", Id: id, Command: command}); err != nil {
		return BashResult{}, err
	}
	select {
	case result := <-wait:
		return result.Result, result.Err
	case <-ctx.Done():
		return BashResult{}, ctx.Err()
	}
}

// AbortBash stops the current RPC-started shell command.
func (p *Process) AbortBash(ctx context.Context) error {
	id := "abort-bash-" + newRunID()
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
	}
}

func (p *Process) finishBashResponse(frame *wireFrame) bool {
	if frame.Command != "bash" {
		return false
	}
	p.mu.Lock()
	wait := p.bashPending[frame.Id]
	delete(p.bashPending, frame.Id)
	p.mu.Unlock()
	if wait == nil {
		return true
	}
	if !frame.Success {
		wait <- bashCommandResult{Err: shellResponseError("bash", frame)}
		return true
	}
	var result BashResult
	if len(frame.Data) > 0 {
		if err := json.Unmarshal(frame.Data, &result); err != nil {
			wait <- bashCommandResult{Err: err}
			return true
		}
	}
	wait <- bashCommandResult{Result: result}
	return true
}

func (p *Process) finishAbortBashResponse(frame *wireFrame) bool {
	if frame.Command != "abort_bash" {
		return false
	}
	p.mu.Lock()
	wait := p.abortBashPending[frame.Id]
	delete(p.abortBashPending, frame.Id)
	p.mu.Unlock()
	if wait == nil {
		return true
	}
	if !frame.Success {
		wait <- shellResponseError("abort_bash", frame)
		return true
	}
	wait <- nil
	return true
}

func shellResponseError(command string, frame *wireFrame) error {
	message := responseErrorMessage(frame.Error)
	if message == "" {
		return fmt.Errorf("omp: %s failed", command)
	}
	return fmt.Errorf("omp: %s failed: %s", command, message)
}

func (p *Process) failPendingBash() {
	p.mu.Lock()
	bash := p.bashPending
	abort := p.abortBashPending
	p.bashPending = make(map[string]chan bashCommandResult)
	p.abortBashPending = make(map[string]chan error)
	p.mu.Unlock()

	err := errors.New("omp: process ended before the shell command completed")
	for _, wait := range bash {
		select {
		case wait <- bashCommandResult{Err: err}:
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

type outBash struct {
	Type    string `json:"type"`
	Id      string `json:"id"`
	Command string `json:"command"`
}

type outAbortBash struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

var _ harness.ShellRunner = (*Process)(nil)

// RunShell adapts the OMP bash command to the workspace shell contract.
func (p *Process) RunShell(ctx context.Context, command string) (harness.ShellResult, error) {
	result, err := p.Bash(ctx, command)
	if err != nil {
		return harness.ShellResult{}, err
	}
	var full *string
	if result.ArtifactId != nil {
		full = result.ArtifactId
	}
	return harness.ShellResult{
		Output: result.Output, ExitCode: result.ExitCode, Cancelled: result.Cancelled,
		Truncated: result.Truncated, FullOutput: full,
	}, nil
}

// AbortShell adapts abort_bash.
func (p *Process) AbortShell(ctx context.Context) error { return p.AbortBash(ctx) }
