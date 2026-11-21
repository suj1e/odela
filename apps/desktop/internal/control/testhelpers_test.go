//go:build !windows

package control

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func testPaths(t *testing.T) Paths {
	t.Helper()
	dir, err := os.MkdirTemp("", "odela-ctl-")
	if err != nil {
		t.Fatalf("temp dir: %v", err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	return Paths{
		Socket: filepath.Join(dir, "control.sock"),
		Token:  filepath.Join(dir, "control.token"),
	}
}

func startTestServer(t *testing.T) (Paths, *FakeDispatcher) {
	t.Helper()
	paths := testPaths(t)
	fake := &FakeDispatcher{}
	fake.SetResult(map[string]any{"panes": []any{}})

	server, err := NewServer(ServerConfig{Paths: paths, Dispatcher: fake})
	if err != nil {
		t.Fatalf("NewServer: %v", err)
	}
	if err := server.Start(); err != nil {
		t.Fatalf("Start: %v", err)
	}
	done := make(chan error, 1)
	go func() { done <- server.Serve() }()
	t.Cleanup(func() {
		if err := server.Close(); err != nil {
			t.Errorf("Close: %v", err)
		}
		select {
		case err := <-done:
			if err != nil {
				t.Errorf("Serve: %v", err)
			}
		case <-time.After(5 * time.Second):
			t.Error("Serve did not stop after Close")
		}
	})
	return paths, fake
}

func authorizedConn(t *testing.T, paths Paths) *frameConn {
	t.Helper()
	token, err := readToken(paths.Token)
	if err != nil {
		t.Fatalf("read token: %v", err)
	}
	conn, err := dialControl(context.Background(), paths.Socket)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	t.Cleanup(func() { _ = conn.Close() })

	frames := newFrameConn(conn)
	if err := frames.send(authRequest{ProtocolVersion: protocol.ControlV1, Token: token}); err != nil {
		t.Fatalf("send auth: %v", err)
	}
	var ack authResponse
	if err := frames.receive(&ack); err != nil {
		t.Fatalf("receive auth: %v", err)
	}
	if !ack.Ok {
		t.Fatalf("auth rejected: %+v", ack.Error)
	}
	return frames
}
