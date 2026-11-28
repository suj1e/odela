//go:build windows

package control

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net"

	"github.com/Microsoft/go-winio"
)

func pipeName(path string) string {
	sum := sha256.Sum256([]byte(path))
	return `\\.\pipe\odela-control-` + hex.EncodeToString(sum[:8])
}

func listenControl(path string) (net.Listener, error) {
	return winio.ListenPipe(pipeName(path), &winio.PipeConfig{
		SecurityDescriptor: "D:P(A;;GA;;;OW)",
	})
}

func dialControl(ctx context.Context, path string) (net.Conn, error) {
	return winio.DialPipeContext(ctx, pipeName(path))
}

func chmodControlSocket(string) error { return nil }
