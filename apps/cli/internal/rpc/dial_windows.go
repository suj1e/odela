//go:build windows

package rpc

import (
	"context"
	"io"
	"net"
	"os"
	"strings"
	"time"
)

const pipePrefix = `\\.\pipe\`

type fileConn struct {
	file *os.File
}

func (c fileConn) Read(p []byte) (int, error)  { return c.file.Read(p) }
func (c fileConn) Write(p []byte) (int, error) { return c.file.Write(p) }
func (c fileConn) Close() error                { return c.file.Close() }
func (c fileConn) SetDeadline(time.Time) error { return nil }

type netConn struct {
	net.Conn
}

func (c netConn) SetDeadline(t time.Time) error { return c.Conn.SetDeadline(t) }

func dialSocket(ctx context.Context, path string) (io.ReadWriteCloser, deadlineSetter, error) {
	if strings.HasPrefix(path, pipePrefix) {
		f, err := os.OpenFile(path, os.O_RDWR, 0)
		if err != nil {
			return nil, nil, err
		}
		fc := fileConn{file: f}
		return fc, fc, nil
	}
	var d net.Dialer
	conn, err := d.DialContext(ctx, "unix", path)
	if err != nil {
		return nil, nil, err
	}
	nc := netConn{conn}
	return nc, nc, nil
}
