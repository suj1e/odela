//go:build !windows

package client

import (
	"context"
	"net"
	"time"
)

func dialSocket(ctx context.Context, socket string) (net.Conn, error) {
	dialer := net.Dialer{Timeout: 5 * time.Second}
	return dialer.DialContext(ctx, "unix", socket)
}
