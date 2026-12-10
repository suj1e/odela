// Package pi adapts the Pi `--mode rpc` JSONL protocol to workspace commands
// and events. Raw Pi frames never leave this package.
package pi

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os/exec"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// Config configures the Pi adapter. Zero values use the production defaults.
// Pi owns approval and compaction policy; odela does not inject either.
type Config struct {
	// Binary is the Pi executable. Defaults to "pi".
	Binary string
	// SessionDir maps to Pi's --session-dir. Empty leaves Pi's default.
	SessionDir string
	// Environment overlays the host environment for the Pi process.
	Environment map[string]string
	// Args are appended for local experiments. Reserved flags that would
	// replace the adapter's session, model, or protocol mode are rejected.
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

// NativeSessionNames lets Pi choose the session file name in its default
// directory instead of having core preassign a file.
func (a *Adapter) NativeSessionNames() bool { return true }

// Name is the user-facing harness label.
func (a *Adapter) Name() string { return "Pi" }

// Check reports whether the Pi binary is installed.
func (a *Adapter) Check(ctx context.Context) (bool, string) {
	return harness.CheckBinary(ctx, a.config.Binary)
}

// Capabilities declares what the Pi adapter supports. Pi 1.6.0 RPC exposes
// select/confirm/input/editor dialogs, a get_commands catalog, a
// get_available_models catalog, steering/follow-up prompts plus clear_queue,
// manual compaction, automatic retry/compaction toggles, queue modes,
// model/thinking cycling and a harness-context bash shell, but has no
// ask/form dialog, no localized command output stream, and no per-message
// queue editing: queue.remove and queue.promote remain unsupported and Send
// rejects them with ErrUnsupportedCommand.
func (a *Adapter) Capabilities() harness.Capabilities {
	return harness.Capabilities{
		UI: []protocol.UiRequestMethod{
			protocol.UiMethodSelect,
			protocol.UiMethodConfirm,
			protocol.UiMethodInput,
			protocol.UiMethodEditor,
		},
		Commands:      true,
		CommandOutput: false,
		// Queue is true for the supported subset only: steer/follow-up
		// prompts, queue_update and clear_queue. remove/promote stay rejected.
		Queue:        true,
		Steer:        true,
		FollowUp:     true,
		QueueRemove:  false,
		QueuePromote: false,
		QueueClear:   true,
		ModelPicker:  true,
		// Pi 1.6.0 exposes get_entries/get_tree and fork/clone, but no RPC
		// branch navigation or label mutation, so only these read/derive
		// operations are advertised.
		SessionTree: true,
		Fork:        true,
		Compaction:  true,
		Branch:      false,
		HostTools:   false,
		// Pi subagent state is observed (sync tool results and the async
		// pi-subagents widget) and emitted as subagent.updated, but stays
		// unadvertised: the desktop pane always offers a child transcript,
		// and pi-subagents provides neither a session file nor a Pi RPC
		// transcript read. Advertising would promise a transcript this
		// adapter cannot serve. Observation remains renderable as rows.
		Subagents: false,
		Resume:    true,
		// RuntimeControl covers Pi's auto retry/compaction, queue modes and
		// model/thinking cycling. Fast/slow/interrupt/cache-warming have no Pi
		// equivalent and are not advertised.
		RuntimeControl: true,
		Shell:          true,
		RuntimeControls: []protocol.CommandSessionControlOp{
			protocol.SessionControlAutoCompaction,
			protocol.SessionControlAutoRetry,
			protocol.SessionControlAbortRetry,
			protocol.SessionControlSteeringMode,
			protocol.SessionControlFollowUpMode,
			protocol.SessionControlCycleModel,
			protocol.SessionControlCycleThinking,
		},
	}
}

// Spawn starts `pi --mode rpc`. Pi has no ready frame, so Spawn returns only
// after a get_state round trip proves the process is usable.
func (a *Adapter) Spawn(ctx context.Context, input harness.SpawnInput) (harness.Process, error) {
	launch, err := a.launch(input)
	if err != nil {
		return nil, err
	}
	command := exec.CommandContext(ctx, a.config.Binary, launch.args...)
	command.Env = launch.env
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
		if errors.Is(err, exec.ErrNotFound) {
			return nil, fmt.Errorf("%w: %s not found in PATH", harness.ErrUnavailable, a.config.Binary)
		}
		return nil, fmt.Errorf("pi: start %s: %w", a.config.Binary, err)
	}
	process := newProcess(input.SessionID, stdout, stdin, command)
	if err := process.handshake(ctx); err != nil {
		_ = command.Process.Kill()
		_ = command.Wait()
		stderrText := stderr.String()
		// The Pi launcher execs a Node entry point; a GUI-launched core can
		// find pi but not the node its shebang needs.
		if strings.Contains(stderrText, "env: node: No such file or directory") {
			return nil, fmt.Errorf("%w: pi is installed but Node.js is not in PATH", harness.ErrUnavailable)
		}
		return nil, fmt.Errorf("pi: handshake: %w (stderr: %s)", err, tail(stderrText, 512))
	}
	process.start()
	return process, nil
}

// ReadTranscript rebuilds workspace messages from Pi's native session file.
func (a *Adapter) ReadTranscript(ctx context.Context, record protocol.Session) ([]protocol.Message, error) {
	if record.NativeSessionFile == nil || strings.TrimSpace(*record.NativeSessionFile) == "" {
		return nil, fmt.Errorf("pi: native session file is not available for session %s", record.Id)
	}
	return readTranscript(ctx, *record.NativeSessionFile, record.Id)
}

func tail(value string, limit int) string {
	if len(value) <= limit {
		return value
	}
	return value[len(value)-limit:]
}
