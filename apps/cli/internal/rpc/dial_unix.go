//go:build !windows

package rpc

import (
	"context"
	"io"
	"net"
	"time"
)

type netConn struct {
	net.Conn
}

func (c netConn) SetDeadline(t time.Time) error { return c.Conn.SetDeadline(t) }

func dialSocket(ctx context.Context, path string) (io.ReadWriteCloser, deadlineSetter, error) {
	var d net.Dialer
	conn, err := d.DialContext(ctx, "unix", path)
	if err != nil {
		return nil, nil, err
	}
	nc := netConn{conn}
	return nc, nc, nil
}
