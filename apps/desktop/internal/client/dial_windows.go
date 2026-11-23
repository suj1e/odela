//go:build windows

package client

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net"

	"github.com/Microsoft/go-winio"
)

func pipeName(socket string) string {
	sum := sha256.Sum256([]byte(socket))
	return `\\.\pipe\odela-core-` + hex.EncodeToString(sum[:8])
}

func dialSocket(ctx context.Context, socket string) (net.Conn, error) {
	return winio.DialPipeContext(ctx, pipeName(socket))
}
