// Package omp adapts the OMP `--mode rpc-ui` JSONL protocol to workspace
// commands and events. Raw OMP frames never leave this package.
package omp

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"os/exec"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// Config configures the OMP adapter. Zero values use the M1 defaults.
type Config struct {
	// Binary is the OMP executable. Defaults to "omp".
	Binary string
	// SessionDir maps to OMP's --session-dir. Empty leaves OMP's default.
	SessionDir string
	// ApprovalMode maps to --approval-mode. Defaults to "always-ask".
	ApprovalMode string
	// ThinkingLevel maps to --thinking. Defaults to "low".
	ThinkingLevel string
	// Args are appended last for local experiments and smoke tests.
	Args []string
}

// Adapter implements harness.Adapter for OMP.
type Adapter struct {
	config Config
}

// New returns an OMP adapter.
func New(config Config) *Adapter {
	if config.Binary == "" {
		config.Binary = "omp"
	}
	if config.ApprovalMode == "" {
		config.ApprovalMode = "always-ask"
	}
	if config.ThinkingLevel == "" {
		config.ThinkingLevel = "low"
	}
	return &Adapter{config: config}
}

// ID returns the OMP harness identifier.
func (a *Adapter) ID() protocol.HarnessId { return protocol.HarnessIdOmp }

// Capabilities declares what the OMP adapter supports.
func (a *Adapter) Capabilities() harness.Capabilities {
	return harness.Capabilities{
		UI: []protocol.UiRequestMethod{
			protocol.UiMethodSelect,
			protocol.UiMethodConfirm,
			protocol.UiMethodInput,
			protocol.UiMethodEditor,
			protocol.UiMethodAsk,
			protocol.UiMethodForm,
			protocol.UiMethodOpenUrl,
		},
		Commands:       true,
		CommandOutput:  true,
		Queue:          true,
		Steer:          true,
		FollowUp:       true,
		QueueRemove:    true,
		QueuePromote:   true,
		QueueClear:     false,
		ModelPicker:    true,
		WordPrediction: true,
		HostTools:      true,
		Subagents:      true,
		Btw:            true,
		Goals:          true,
		Auth:           true,
		SessionTree:    true,
		Branch:         true,
		Fork:           true,
		Resume:         true,
		Compaction:     true,
		RuntimeControl: true,
		Shell:          true,
		RuntimeControls: []protocol.CommandSessionControlOp{
			protocol.SessionControlAutoCompaction,
			protocol.SessionControlAutoRetry,
			protocol.SessionControlAbortRetry,
			protocol.SessionControlFastMode,
			protocol.SessionControlSlowMode,
			protocol.SessionControlSteeringMode,
			protocol.SessionControlFollowUpMode,
			protocol.SessionControlInterruptMode,
			protocol.SessionControlCycleModel,
			protocol.SessionControlCycleThinking,
			protocol.SessionControlCacheWarming,
		},
	}
}

// Spawn starts `omp --mode rpc-ui`, waits for its ready frame, validates the
// protocol version and sends the get_state and set_ask_dialog bootstrap
// commands before returning.
func (a *Adapter) Spawn(ctx context.Context, input harness.SpawnInput) (harness.Process, error) {
	command := exec.CommandContext(ctx, a.config.Binary, a.args(input)...)
	harness.HideConsole(command)
	if input.Cwd != "" {
		command.Dir = input.Cwd
	}
	stdin, err := command.StdinPipe()
	if err != nil {
		return nil, err
	}
	stdout, err := command.StdoutPipe()
	if err != nil {
		return nil, err
	}
	var stderr bytes.Buffer
	command.Stderr = &stderr
	if err := command.Start(); err != nil {
		return nil, fmt.Errorf("omp: start %s: %w", a.config.Binary, err)
	}
	process := newProcess(input.SessionID, stdout, stdin, command)
	process.cwd = input.Cwd
	process.hostTools = input.HostTools
	process.hostURISchemes = input.HostURISchemes
	if err := process.handshake(ctx); err != nil {
		_ = command.Process.Kill()
		_ = command.Wait()
		return nil, fmt.Errorf("omp: handshake: %w (stderr: %s)", err, tail(stderr.String(), 512))
	}
	process.start()
	return process, nil
}

// args builds the OMP command line. Resume is passed through untouched so the
// native session file stays the source of truth.
func (a *Adapter) args(input harness.SpawnInput) []string {
	args := []string{"--mode", "rpc-ui"}
	if input.Cwd != "" {
		args = append(args, "--cwd", input.Cwd)
	}
	if a.config.SessionDir != "" {
		args = append(args, "--session-dir", a.config.SessionDir)
	}
	approvalMode := a.config.ApprovalMode
	if input.ApprovalMode != "" {
		approvalMode = input.ApprovalMode
	}
	if approvalMode != "" {
		args = append(args, "--approval-mode", approvalMode)
	}
	if a.config.ThinkingLevel != "" {
		args = append(args, "--thinking", a.config.ThinkingLevel)
	}
	if input.Model != "" {
		args = append(args, "--model", input.Model)
	}
	if input.SessionFile != "" {
		// A new session reserves a path for the harness to fill; OMP's
		// --resume rejects a file that does not exist yet.
		if _, err := os.Stat(input.SessionFile); err == nil {
			args = append(args, "--resume", input.SessionFile)
		}
	}
	return append(args, a.config.Args...)
}

func tail(value string, limit int) string {
	if len(value) <= limit {
		return value
	}
	return value[len(value)-limit:]
}
