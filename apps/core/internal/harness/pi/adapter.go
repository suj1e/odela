// Package pi adapts the Pi `--mode rpc` JSONL protocol to workspace commands
// and events. Raw Pi frames never leave this package.
package pi

import (
	"bytes"
	"context"
	"fmt"
	"os/exec"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// Config configures the Pi adapter. Zero values use the production defaults.
type Config struct {
	// Binary is the Pi executable. Defaults to "pi".
	Binary string
	// SessionDir maps to Pi's --session-dir. Empty leaves Pi's default.
	SessionDir string
	// Args are appended last for local experiments and smoke tests.
	Args []string
}

// Adapter implements harness.Adapter for Pi.
type Adapter struct {
	config Config
}

// New returns a Pi adapter.
func New(config Config) *Adapter {
	if config.Binary == "" {
		config.Binary = "pi"
	}
	return &Adapter{config: config}
}

// ID returns the Pi harness identifier.
func (a *Adapter) ID() protocol.HarnessId { return protocol.HarnessIdPi }

// Capabilities declares what the Pi adapter supports.
func (a *Adapter) Capabilities() harness.Capabilities {
	return harness.Capabilities{
		UI: []protocol.UiRequestMethod{
			protocol.UiMethodSelect,
			protocol.UiMethodConfirm,
			protocol.UiMethodInput,
			protocol.UiMethodEditor,
			protocol.UiMethodAsk,
		},
		HostTools: false,
		Subagents: false,
		Fork:      false,
		Resume:    true,
	}
}

// Spawn starts `pi --mode rpc`. Pi has no ready frame, so Spawn returns only
// after a get_state round trip proves the process is usable.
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
		return nil, fmt.Errorf("pi: start %s: %w", a.config.Binary, err)
	}
	process := newProcess(input.SessionID, stdout, stdin, command)
	if err := process.handshake(ctx); err != nil {
		_ = command.Process.Kill()
		_ = command.Wait()
		return nil, fmt.Errorf("pi: handshake: %w (stderr: %s)", err, tail(stderr.String(), 512))
	}
	process.start()
	return process, nil
}

// ReadTranscript rebuilds workspace messages from Pi's native session file.
func (a *Adapter) ReadTranscript(ctx context.Context, record protocol.Session) ([]protocol.Message, error) {
	if record.NativeSessionFile == nil {
		return nil, nil
	}
	return readTranscript(ctx, *record.NativeSessionFile, record.Id)
}

// args builds the Pi command line. The working directory is the process cwd;
// resume passes the native session file through untouched.
func (a *Adapter) args(input harness.SpawnInput) []string {
	args := []string{"--mode", "rpc"}
	if a.config.SessionDir != "" {
		args = append(args, "--session-dir", a.config.SessionDir)
	}
	if input.Model != "" {
		args = append(args, "--model", input.Model)
	}
	if input.SessionFile != "" {
		args = append(args, "--session", input.SessionFile)
	}
	return append(args, a.config.Args...)
}

func tail(value string, limit int) string {
	if len(value) <= limit {
		return value
	}
	return value[len(value)-limit:]
}
