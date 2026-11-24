//go:build !windows

package transport

import (
	"net"
	"os"
)

// listen binds the local IPC endpoint. Unix sockets are used on darwin and
// linux; Windows uses named pipes, see listen_windows.go.
func listen(path string) (net.Listener, error) {
	return net.Listen("unix", path)
}

// dial connects to a local IPC endpoint.
func dial(path string) (net.Conn, error) {
	return net.Dial("unix", path)
}

// restrictSocket makes the socket reachable only by the current user.
func restrictSocket(path string) error {
	return os.Chmod(path, 0o600)
}
