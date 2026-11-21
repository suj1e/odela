//go:build windows

package control

import (
	"context"
	"errors"
	"net"
)

// errWindowsTransport marks the named-pipe transport as not implemented yet.
// It is a build-tagged stub so the rest of the control plane and the CLI stay
// platform-neutral. The CLI maps dial failures to not_running.
var errWindowsTransport = errors.New("control: Windows named pipe transport is not implemented")

func listenControl(string) (net.Listener, error) {
	return nil, errWindowsTransport
}

func dialControl(context.Context, string) (net.Conn, error) {
	return nil, errWindowsTransport
}

func chmodControlSocket(string) error { return nil }
