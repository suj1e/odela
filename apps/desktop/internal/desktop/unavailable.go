package desktop

import (
	"context"
	"errors"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// errCoreUnavailable is returned by commands when core could not be reached and
// no fake client is allowed.
var errCoreUnavailable = errors.New("desktop: core 不可达")

// unavailableClient reports a disconnected core and produces no events, so chat
// shows an empty transcript rather than fake turns.
type unavailableClient struct {
	status client.CoreStatus
	err    error
}

func newUnavailableClient(err error) *unavailableClient {
	if err == nil {
		err = errCoreUnavailable
	}
	return &unavailableClient{
		status: client.CoreStatus{State: client.StateDisconnected, Err: err.Error()},
		err:    err,
	}
}

func (c *unavailableClient) Send(context.Context, protocol.Command) error { return c.err }
func (c *unavailableClient) Events() <-chan protocol.Event                { return nil }
func (c *unavailableClient) Snapshot(context.Context) (protocol.EventSessionSnapshot, error) {
	return protocol.EventSessionSnapshot{}, c.err
}
func (c *unavailableClient) Reconnect(context.Context) error { return c.err }
func (c *unavailableClient) Status() client.CoreStatus       { return c.status }
