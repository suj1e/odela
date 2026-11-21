//go:build !windows

package control

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func TestClientServerRoundTrip(t *testing.T) {
	paths, fake := startTestServer(t)
	client := NewClient(ClientConfig{Paths: paths})

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	data, err := client.Do(ctx, protocol.CommandPaneList, nil)
	if err != nil {
		t.Fatalf("Do: %v", err)
	}
	if _, ok := data["panes"]; !ok {
		t.Fatalf("response data = %v, want panes", data)
	}

	requests := fake.Requests()
	if len(requests) != 1 {
		t.Fatalf("dispatcher requests = %d, want 1", len(requests))
	}
	if requests[0].Command != protocol.CommandPaneList {
		t.Errorf("dispatched command = %q, want %q", requests[0].Command, protocol.CommandPaneList)
	}
	if requests[0].ProtocolVersion != protocol.ControlV1 {
		t.Errorf("dispatched protocol version = %q", requests[0].ProtocolVersion)
	}
}

func TestServerFilePermissions(t *testing.T) {
	paths, _ := startTestServer(t)

	tokenInfo, err := os.Stat(paths.Token)
	if err != nil {
		t.Fatalf("stat token: %v", err)
	}
	if got := tokenInfo.Mode().Perm(); got != 0o600 {
		t.Errorf("token mode = %04o, want 0600", got)
	}
	socketInfo, err := os.Stat(paths.Socket)
	if err != nil {
		t.Fatalf("stat socket: %v", err)
	}
	if got := socketInfo.Mode().Perm(); got != 0o600 {
		t.Errorf("socket mode = %04o, want 0600", got)
	}
}

func TestTokenMismatchRejected(t *testing.T) {
	paths, fake := startTestServer(t)
	client := NewClient(ClientConfig{Paths: paths, Token: "not-the-real-token"})

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_, err := client.Do(ctx, protocol.CommandPaneList, nil)
	if err == nil {
		t.Fatal("Do with a wrong token succeeded")
	}
	if !IsCode(err, protocol.ControlErrorPermissionDenied) {
		t.Fatalf("error = %v, want permission_denied", err)
	}
	if got := ExitCode(err); got != ExitPermissionDenied {
		t.Fatalf("exit = %d, want %d", got, ExitPermissionDenied)
	}
	if got := len(fake.Requests()); got != 0 {
		t.Fatalf("dispatched %d requests with a bad token, want 0", got)
	}
}

func TestNotRunning(t *testing.T) {
	paths := testPaths(t)
	client := NewClient(ClientConfig{Paths: paths, DialTimeout: 100 * time.Millisecond})

	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	_, err := client.Do(ctx, protocol.CommandPaneList, nil)
	if err == nil {
		t.Fatal("Do against a missing server succeeded")
	}
	if !IsCode(err, protocol.ControlErrorNotRunning) {
		t.Fatalf("error = %v, want not_running", err)
	}
	if got := ExitCode(err); got != ExitNotRunning {
		t.Fatalf("exit = %d, want %d", got, ExitNotRunning)
	}
	if Running(ctx, paths) {
		t.Fatal("Running reported true without a server")
	}
}

func TestServerRejectsInvalidRequest(t *testing.T) {
	paths, fake := startTestServer(t)
	frames := authorizedConn(t, paths)

	req := protocol.ControlRequest{
		Id:              "bad-url",
		ProtocolVersion: protocol.ControlV1,
		Command:         protocol.CommandBrowserOpen,
		Args:            map[string]any{"url": "javascript:alert(1)"},
	}
	if err := frames.send(req); err != nil {
		t.Fatalf("send: %v", err)
	}
	var resp protocol.ControlResponse
	if err := frames.receive(&resp); err != nil {
		t.Fatalf("receive: %v", err)
	}
	if resp.Ok || resp.Error == nil {
		t.Fatalf("response = %+v, want an error", resp)
	}
	if resp.Error.Code != protocol.ControlErrorInvalidArgument {
		t.Fatalf("error code = %q, want invalid_argument", resp.Error.Code)
	}
	if resp.Error.ExitCode == nil || *resp.Error.ExitCode != protocol.ExitCodeInvalidArgument {
		t.Fatalf("error exitCode = %v, want 3", resp.Error.ExitCode)
	}
	if got := len(fake.Requests()); got != 0 {
		t.Fatalf("dispatched %d invalid requests, want 0", got)
	}
}

func TestServerRejectsBadAuthToken(t *testing.T) {
	paths, _ := startTestServer(t)
	conn, err := dialControl(context.Background(), paths.Socket)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	defer conn.Close()
	frames := newFrameConn(conn)
	if err := frames.send(authRequest{ProtocolVersion: protocol.ControlV1, Token: "wrong"}); err != nil {
		t.Fatalf("send auth: %v", err)
	}
	var ack authResponse
	if err := frames.receive(&ack); err != nil {
		t.Fatalf("receive auth: %v", err)
	}
	if ack.Ok || ack.Error == nil {
		t.Fatalf("auth = %+v, want rejection", ack)
	}
	if ack.Error.Code != protocol.ControlErrorPermissionDenied {
		t.Fatalf("auth error = %q, want permission_denied", ack.Error.Code)
	}
}

func TestServerRejectsMalformedFrame(t *testing.T) {
	paths, _ := startTestServer(t)
	frames := authorizedConn(t, paths)

	if _, err := frames.writer.WriteString("not json\n"); err != nil {
		t.Fatalf("write malformed frame: %v", err)
	}
	if err := frames.writer.Flush(); err != nil {
		t.Fatalf("flush malformed frame: %v", err)
	}

	var resp protocol.ControlResponse
	if err := frames.receive(&resp); err != nil {
		t.Fatalf("receive: %v", err)
	}
	if resp.Ok || resp.Error == nil {
		t.Fatalf("response = %+v, want invalid_argument", resp)
	}
	if resp.Error.Code != protocol.ControlErrorInvalidArgument {
		t.Fatalf("error code = %q, want invalid_argument", resp.Error.Code)
	}
}
