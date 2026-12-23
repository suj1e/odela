//go:build !windows

package socket

import (
	"context"
	"errors"
	"net"
)

var errNoPipe = errors.New("named pipes are only supported on Windows")

func listenPipe(string) (net.Listener, error) { return nil, errNoPipe }

func dialPipe(context.Context, string) (net.Conn, error) { return nil, errNoPipe }
