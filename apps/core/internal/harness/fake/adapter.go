// Package fake is a deterministic in-process harness used by tests and CI.
// It implements the same adapter contract as real harnesses and scripts one
// complete turn, including a UI request, abort and resume.
package fake

import (
	"context"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// ID is the harness id reported by the fake adapter. The contract enum grows
// additively when a harness ships; fake never ships to users.
const ID protocol.HarnessId = "fake"

// Adapter is the fake harness adapter.
type Adapter struct{}

// New returns a fake adapter.
func New() *Adapter { return &Adapter{} }

// ID returns the fake harness identifier.
func (a *Adapter) ID() protocol.HarnessId { return ID }

// Capabilities declares the same feature surface as the real adapters so core
// paths can be exercised without a model.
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
		Subagents: true,
		Fork:      false,
		Resume:    true,
	}
}

// Spawn starts a fake process. A non-empty input.SessionFile resumes the
// messages recorded there.
func (a *Adapter) Spawn(ctx context.Context, input harness.SpawnInput) (harness.Process, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	messages, err := readNative(input.SessionFile)
	if err != nil {
		return nil, err
	}
	return newProcess(input, messages, time.Now), nil
}

// ReadTranscript rebuilds messages from the fake native session file.
func (a *Adapter) ReadTranscript(ctx context.Context, record protocol.Session) ([]protocol.Message, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if record.NativeSessionFile == nil {
		return nil, nil
	}
	return readNative(*record.NativeSessionFile)
}
