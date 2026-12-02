package remote

import (
	"bytes"
	"context"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

type testHub struct {
	events chan protocol.Event
}

func (h *testHub) Handle(_ context.Context, cmd protocol.Command) protocol.Response {
	disc, err := cmd.Discriminator()
	if err == nil && disc == string(protocol.CommandTypeSessionList) {
		value, err := cmd.AsCommandSessionList()
		if err == nil {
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

func startRemote(t *testing.T, hub *testHub, cfg Config) *Server {
	t.Helper()
	server, err := NewServer(cfg, hub)
	if err != nil {
		t.Fatalf("new remote server: %v", err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- server.Serve(ctx) }()
	t.Cleanup(func() {
		cancel()
		server.Close()
		select {
		case <-done:
		case <-time.After(2 * time.Second):
			t.Error("remote server did not stop")
		}
	})
	return server
}

func listCommand(t *testing.T, id string) []byte {
	t.Helper()
	var command protocol.Command
	if err := command.FromCommandSessionList(protocol.CommandSessionList{
		Id:              id,
		ProtocolVersion: protocol.V1,
	}); err != nil {
		t.Fatalf("build command: %v", err)
	}
	payload, err := command.MarshalJSON()
	if err != nil {
		t.Fatalf("marshal command: %v", err)
	}
	return payload
}

func TestInfoLifecycleAndTokenAuth(t *testing.T) {
	infoPath := filepath.Join(t.TempDir(), "run", "remote.json")
	hub := &testHub{events: make(chan protocol.Event, 4)}
	server := startRemote(t, hub, Config{InfoPath: infoPath})

	info, err := ReadInfo(infoPath)
	if err != nil {
		t.Fatalf("read info: %v", err)
	}
	if info.Version != InfoVersion || info.ProtocolVersion != ProtocolVersion {
		t.Fatalf("info version = %+v", info)
	}
	if info.Port != server.Port() || info.Token != server.Token() {
		t.Fatalf("info does not match listener")
	}
	if len(info.Token) != 64 {
		t.Fatalf("token length = %d, want 64 hex characters", len(info.Token))
	}
	stat, err := os.Stat(infoPath)
	if err != nil {
		t.Fatalf("stat info: %v", err)
	}
	if runtime.GOOS != "windows" && stat.Mode().Perm() != 0o600 {
		t.Fatalf("info mode = %o, want 600", stat.Mode().Perm())
	}

	client := &http.Client{Timeout: 2 * time.Second}
	body := listCommand(t, "list-1")
	call := func(authorization string) *http.Response {
		t.Helper()
		request, err := http.NewRequest(http.MethodPost, server.URL()+"/rpc", bytes.NewReader(body))
		if err != nil {
			t.Fatalf("new request: %v", err)
		}
		request.Header.Set("Content-Type", "application/json")
		if authorization != "" {
			request.Header.Set("Authorization", authorization)
		}
		response, err := client.Do(request)
		if err != nil {
			t.Fatalf("rpc: %v", err)
		}
		return response
	}

	for _, authorization := range []string{"", "Bearer wrong"} {
		response := call(authorization)
		response.Body.Close()
		if response.StatusCode != http.StatusUnauthorized {
			t.Fatalf("authorization %q status = %d, want 401", authorization, response.StatusCode)
		}
	}
	response := call("Bearer " + server.Token())
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("authorized status = %d, want 200", response.StatusCode)
	}
	if response.Header.Get("Access-Control-Allow-Origin") != "*" {
		t.Fatal("missing CORS allow-origin header")
	}

	preflight, err := http.NewRequest(http.MethodOptions, server.URL()+"/rpc", nil)
	if err != nil {
		t.Fatalf("preflight: %v", err)
	}
	preflightResponse, err := client.Do(preflight)
	if err != nil {
		t.Fatalf("preflight request: %v", err)
	}
	preflightResponse.Body.Close()
	if preflightResponse.StatusCode != http.StatusNoContent {
		t.Fatalf("preflight status = %d, want 204", preflightResponse.StatusCode)
	}

	health, err := client.Get(server.URL() + "/healthz")
	if err != nil {
		t.Fatalf("healthz: %v", err)
	}
	health.Body.Close()
	if health.StatusCode != http.StatusOK {
		t.Fatalf("healthz status = %d, want 200", health.StatusCode)
	}

	if err := server.Close(); err != nil {
		t.Fatalf("close: %v", err)
	}
	if _, err := os.Stat(infoPath); !os.IsNotExist(err) {
		t.Fatalf("remote.json still present after Close: %v", err)
	}
}

func TestRequestLimit(t *testing.T) {
	infoPath := filepath.Join(t.TempDir(), "remote.json")
	hub := &testHub{events: make(chan protocol.Event, 4)}
	server := startRemote(t, hub, Config{InfoPath: infoPath, MaxRequestBytes: 32})

	request, err := http.NewRequest(http.MethodPost, server.URL()+"/rpc", strings.NewReader(strings.Repeat("x", 64)))
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	request.Header.Set("Authorization", "Bearer "+server.Token())
	response, err := (&http.Client{Timeout: 2 * time.Second}).Do(request)
	if err != nil {
		t.Fatalf("rpc: %v", err)
	}
	response.Body.Close()
	if response.StatusCode != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized status = %d, want 413", response.StatusCode)
	}
}

func TestEventStreamForwarding(t *testing.T) {
	infoPath := filepath.Join(t.TempDir(), "remote.json")
	hub := &testHub{events: make(chan protocol.Event, 4)}
	server := startRemote(t, hub, Config{InfoPath: infoPath})

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	url := "ws://" + server.Addr() + "/events?token=" + server.Token()
	if _, _, err := websocket.Dial(ctx, "ws://"+server.Addr()+"/events?token=wrong", nil); err == nil {
		t.Fatal("websocket dial with wrong token succeeded")
	}
	conn, _, err := websocket.Dial(ctx, url, nil)
	if err != nil {
		t.Fatalf("websocket dial: %v", err)
	}
	defer conn.CloseNow()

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

	_, payload, err := conn.Read(ctx)
	if err != nil {
		t.Fatalf("read event: %v", err)
	}
	var received protocol.Event
	if err := received.UnmarshalJSON(payload); err != nil {
		t.Fatalf("decode event: %v", err)
	}
	disc, err := received.Discriminator()
	if err != nil || disc != string(protocol.EventTypeSessionSettled) {
		t.Fatalf("event discriminator = %q, %v", disc, err)
	}
}
