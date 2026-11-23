//go:build windows

package transport

import (
	"crypto/sha256"
	"encoding/hex"
	"net"

	"github.com/Microsoft/go-winio"
)

// pipeName maps the per-user socket path in ADR-0006 to a named pipe. Both
// core and desktop derive the same name from the same path.
func pipeName(path string) string {
	sum := sha256.Sum256([]byte(path))
	return `\\.\pipe\odela-core-` + hex.EncodeToString(sum[:8])
}

func listen(path string) (net.Listener, error) {
	return winio.ListenPipe(pipeName(path), &winio.PipeConfig{
		// Only the owner may open the pipe. The token remains the second
		// authentication factor.
		SecurityDescriptor: "D:P(A;;GA;;;OW)",
	})
}

func dial(path string) (net.Conn, error) {
	return winio.DialPipe(pipeName(path), nil)
}

func restrictSocket(string) error { return nil }
