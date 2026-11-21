//go:build windows

package transport

import (
	"errors"
	"net"
)

var errWindowsStub = errors.New("transport: Windows named pipe support is not implemented yet")

func listen(string) (net.Listener, error) { return nil, errWindowsStub }

func dial(string) (net.Conn, error) { return nil, errWindowsStub }

func restrictSocket(string) error { return nil }
