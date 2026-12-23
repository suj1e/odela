// Package socket resolves and opens odela's local IPC endpoint.
package socket

import (
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

// Default returns the platform default socket path for dataDir.
func Default(dataDir, goos string) string {
	if goos == "windows" {
		return `\\.\pipe\odela`
	}
	return filepath.Join(dataDir, "odela.sock")
}

// Resolve picks the socket path: --socket flag, then ODELA_SOCKET, then default.
func Resolve(dataDir, flagOverride, envOverride, goos string) string {
	if flagOverride != "" {
		return flagOverride
	}
	if envOverride != "" {
		return envOverride
	}
	return Default(dataDir, goos)
}

// IsPipe reports whether path is a Windows named pipe endpoint.
func IsPipe(path string) bool {
	if runtime.GOOS != "windows" {
		return false
	}
	return strings.HasPrefix(strings.ToLower(path), `\\.\pipe\`)
}

// PrepareSocket removes a stale Unix socket file, refusing to delete non-sockets.
func PrepareSocket(path string) error {
	if IsPipe(path) {
		return nil
	}
	info, err := os.Lstat(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if info.Mode()&os.ModeSocket == 0 {
		return fmt.Errorf("socket path %s exists and is not a socket", path)
	}
	return os.Remove(path)
}

// CleanupSocket removes a filesystem socket file; pipes need no cleanup.
func CleanupSocket(path string) {
	if IsPipe(path) {
		return
	}
	_ = os.Remove(path)
}

// Listen opens the local endpoint: named pipe on Windows pipes, AF_UNIX otherwise.
func Listen(path string) (net.Listener, error) {
	if IsPipe(path) {
		return listenPipe(path)
	}
	return net.Listen("unix", path)
}

// Dial connects to the local endpoint.
func Dial(ctx context.Context, path string) (net.Conn, error) {
	if IsPipe(path) {
		return dialPipe(ctx, path)
	}
	var d net.Dialer
	return d.DialContext(ctx, "unix", path)
}
