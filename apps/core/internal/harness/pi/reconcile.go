package pi

import (
	"context"
	"errors"
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// ErrTurnActive protects the resident process from switching sessions while
// Pi is between agent_start and agent_settled.
var ErrTurnActive = errors.New("pi: cannot switch session during an active turn")

// SwitchSession re-points the resident Pi process at the current native file.
// Pi may veto the switch through an extension; cancelled is an error, not a
// silent no-op.
func (p *Process) SwitchSession(ctx context.Context, path string) error {
	p.mu.Lock()
	active := p.turnActive
	p.mu.Unlock()
	if active {
		return ErrTurnActive
	}
	value := path
	data, err := p.SessionQuery(ctx, protocol.CommandSessionQuery{
		Op:          protocol.SessionQuerySwitch,
		SessionPath: &value,
	})
	if err != nil {
		return err
	}
	if cancelled, _ := data["cancelled"].(bool); cancelled {
		return fmt.Errorf("pi: switch_session cancelled")
	}
	return p.refreshStateSync(ctx)
}
