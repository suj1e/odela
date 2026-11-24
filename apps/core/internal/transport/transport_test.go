package transport

import (
	"context"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestTokenFileMode0600(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "run", "core.token")
	token, err := GenerateToken()
	if err != nil {
		t.Fatalf("generate token: %v", err)
	}
	if err := WriteTokenFile(path, token); err != nil {
		t.Fatalf("write token: %v", err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatalf("stat token: %v", err)
	}
	if runtime.GOOS != "windows" {
		if mode := info.Mode().Perm(); mode != 0o600 {
			t.Fatalf("token mode = %o, want 600", mode)
		}
	}
	read, err := ReadTokenFile(path)
	if err != nil {
		t.Fatalf("read token: %v", err)
	}
	if read != token {
		t.Fatalf("token round trip mismatch")
	}
	// Rewriting must preserve the restrictive mode.
	if err := WriteTokenFile(path, token); err != nil {
		t.Fatalf("rewrite token: %v", err)
	}
	info, err = os.Stat(path)
	if err != nil {
		t.Fatalf("stat rewritten token: %v", err)
	}
	if runtime.GOOS != "windows" {
		if mode := info.Mode().Perm(); mode != 0o600 {
			t.Fatalf("rewritten token mode = %o, want 600", mode)
		}
	}
}

type testHub struct {
	events chan protocol.Event
}

func (h *testHub) Handle(_ context.Context, cmd protocol.Command) protocol.Response {
	disc, err := cmd.Discriminator()
	if err == nil && disc == string(protocol.CommandTypeSessionList) {
		value, err := cmd.AsCommandSessionList()
		if err == nil {
			if value.Id == "big-snapshot" {
				result := map[string]interface{}{"data": strings.Repeat("x", 2<<20)}
				return protocol.Response{Id: value.Id, Ok: true, ProtocolVersion: protocol.V1, Result: &result}
			}
			return protocol.Response{Id: value.Id, Ok: true, ProtocolVersion: protocol.V1}
		}
	}
	return protocol.Response{
		Ok:              false,
		ProtocolVersion: protocol.V1,
		Error:           &protocol.Error{Code: protocol.ErrorCodeBadRequest, Message: "unsupported"},
	}
}

func (h *testHub) SubscribeEvents(context.Context) (<-chan protocol.Event, func()) {
	return h.events, func() {}
}

func TestServerClientRoundTrip(t *testing.T) {
	dir := t.TempDir()
	socketPath := filepath.Join(dir, "run", "core.sock")
	tokenPath := filepath.Join(dir, "run", "core.token")
	hub := &testHub{events: make(chan protocol.Event, 8)}
	server, err := NewServer(Config{SocketPath: socketPath, TokenPath: tokenPath}, hub)
	if err != nil {
		t.Fatalf("new server: %v", err)
	}
	t.Cleanup(func() { server.Close() })

	info, err := os.Stat(tokenPath)
	if err != nil {
		t.Fatalf("stat server token: %v", err)
	}
	if runtime.GOOS != "windows" {
		if mode := info.Mode().Perm(); mode != 0o600 {
			t.Fatalf("server token mode = %o, want 600", mode)
		}
	}

	ctx, cancel := context.WithCancel(context.Background())
	serveErr := make(chan error, 1)
	go func() { serveErr <- server.Serve(ctx) }()
	t.Cleanup(func() {
		cancel()
		select {
		case <-serveErr:
		case <-time.After(2 * time.Second):
			t.Error("server did not stop")
		}
	})

	if _, err := Dial(context.Background(), socketPath, "wrong-token"); err == nil {
		t.Fatal("dial with wrong token succeeded")
	}

	token, err := ReadTokenFile(tokenPath)
	if err != nil {
		t.Fatalf("read token: %v", err)
	}
	client, err := Dial(context.Background(), socketPath, token)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	defer client.Close()

	var listCommand protocol.Command
	if err := listCommand.FromCommandSessionList(protocol.CommandSessionList{
		Id:              "list-1",
		ProtocolVersion: protocol.V1,
	}); err != nil {
		t.Fatalf("build command: %v", err)
	}
	response, err := client.Call(context.Background(), listCommand)
	if err != nil {
		t.Fatalf("call: %v", err)
	}
	if !response.Ok || response.Id != "list-1" {
		t.Fatalf("response = %+v", response)
	}

	var bigCommand protocol.Command
	if err := bigCommand.FromCommandSessionList(protocol.CommandSessionList{
		Id:              "big-snapshot",
		ProtocolVersion: protocol.V1,
	}); err != nil {
		t.Fatalf("build big command: %v", err)
	}
	bigResponse, err := client.Call(context.Background(), bigCommand)
	if err != nil {
		t.Fatalf("big call: %v", err)
	}
	if bigResponse.Result == nil {
		t.Fatal("big response has no result")
	}
	data, _ := (*bigResponse.Result)["data"].(string)
	if len(data) <= 1<<20 {
		t.Fatalf("big response data = %d bytes, want > 1 MiB", len(data))
	}

	var event protocol.Event
	if err := event.FromEventSessionSettled(protocol.EventSessionSettled{
		ProtocolVersion: protocol.V1,
		SessionId:       "s-1",
		Seq:             7,
		Reason:          protocol.SettleReasonIdle,
		Type:            protocol.EventTypeSessionSettled,
	}); err != nil {
		t.Fatalf("build event: %v", err)
	}
	hub.events <- event
	select {
	case received := <-client.Events():
		disc, err := received.Discriminator()
		if err != nil || disc != string(protocol.EventTypeSessionSettled) {
			t.Fatalf("event discriminator = %q, %v", disc, err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("timed out waiting for pushed event")
	}
}
