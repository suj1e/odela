//go:build !windows

package control

import (
	"context"
	"net"
	"os"
)

// listenControl binds the Unix control socket.
func listenControl(path string) (net.Listener, error) {
	return net.Listen("unix", path)
}

// dialControl connects to the Unix control socket.
func dialControl(ctx context.Context, path string) (net.Conn, error) {
	var dialer net.Dialer
	return dialer.DialContext(ctx, "unix", path)
}

// chmodControlSocket restricts the socket to the current user, as ADR-0005
// requires alongside the 0600 token.
func chmodControlSocket(path string) error {
	return os.Chmod(path, 0o600)
}
