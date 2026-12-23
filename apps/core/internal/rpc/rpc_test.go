package rpc_test

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/hc"
	"github.com/suj1e/odela/apps/core/internal/hub"
	"github.com/suj1e/odela/apps/core/internal/model"
	"github.com/suj1e/odela/apps/core/internal/rpc"
	"github.com/suj1e/odela/apps/core/internal/service"
	"github.com/suj1e/odela/apps/core/internal/store"
)

type testServer struct {
	ln     net.Listener
	hub    *hub.Hub
	cancel context.CancelFunc
	done   chan error
	once   sync.Once
	err    error
}

func startServer(t *testing.T) *testServer {
	t.Helper()
	st, err := store.New(t.TempDir(), nil)
	if err != nil {
		t.Fatalf("store.New: %v", err)
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("tcp listen: %v", err)
	}
	h := hub.New()
	svc := service.New(service.Options{
		Store:         st,
		HC:            hc.New("hc"),
		Hub:           h,
		Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
		WorkspaceRoot: t.TempDir(),
		SocketPath:    "test.sock",
		Agent:         "pi",
	})
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- rpc.New(ln, svc, h, nil).Serve(ctx) }()
	ts := &testServer{ln: ln, hub: h, cancel: cancel, done: done}
	t.Cleanup(func() { ts.stop(t) })
	return ts
}

func (ts *testServer) stop(t *testing.T) {
	t.Helper()
	ts.once.Do(func() {
		ts.cancel()
		select {
		case ts.err = <-ts.done:
		case <-time.After(3 * time.Second):
			ts.err = context.DeadlineExceeded
		}
	})
	if ts.err != nil {
		t.Errorf("Serve did not stop cleanly: %v", ts.err)
	}
}

func dialServer(t *testing.T, ts *testServer) (net.Conn, *bufio.Reader) {
	t.Helper()
	conn, err := net.DialTimeout("tcp", ts.ln.Addr().String(), 2*time.Second)
	if err != nil {
		t.Fatalf("dial rpc: %v", err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	return conn, bufio.NewReader(conn)
}

func sendLine(t *testing.T, conn net.Conn, line string) {
	t.Helper()
	if err := conn.SetDeadline(time.Now().Add(3 * time.Second)); err != nil {
		t.Fatalf("SetDeadline: %v", err)
	}
	if _, err := conn.Write([]byte(line + "\n")); err != nil {
		t.Fatalf("write: %v", err)
	}
}

func readLine(t *testing.T, reader *bufio.Reader) []byte {
	t.Helper()
	for {
		line, err := reader.ReadBytes('\n')
		if err != nil {
			t.Fatalf("read line: %v", err)
		}
		trimmed := bytes.TrimSpace(line)
		if len(trimmed) > 0 {
			return trimmed
		}
	}
}

func readResponse(t *testing.T, reader *bufio.Reader) map[string]any {
	t.Helper()
	for {
		line := readLine(t, reader)
		var out map[string]any
		if err := json.Unmarshal(line, &out); err != nil {
			t.Fatalf("decode response: %v (%s)", err, line)
		}
		if _, isEvent := out["type"]; isEvent {
			continue
		}
		return out
	}
}

func checkError(t *testing.T, resp map[string]any, code int, kind string) {
	t.Helper()
	errObj, ok := resp["error"].(map[string]any)
	if !ok {
		t.Fatalf("expected error response, got %v", resp)
	}
	if int(errObj["code"].(float64)) != code {
		t.Fatalf("code = %v, want %d (%v)", errObj["code"], code, resp)
	}
	if errObj["data"].(map[string]any)["kind"] != kind {
		t.Fatalf("kind = %v, want %s", errObj["data"], kind)
	}
}

func TestRPCFramingValidationAndErrors(t *testing.T) {
	ts := startServer(t)
	conn, reader := dialServer(t, ts)

	sendLine(t, conn, `{bad`)
	resp := readResponse(t, reader)
	checkError(t, resp, -32700, model.KindParseError)
	if resp["id"] != nil {
		t.Fatalf("parse error id = %v, want null", resp["id"])
	}

	sendLine(t, conn, `{"jsonrpc":"1.0","id":1,"method":"bots.list"}`)
	checkError(t, readResponse(t, reader), -32600, model.KindInvalidRequest)
	sendLine(t, conn, `{"jsonrpc":"2.0","method":"bots.list"}`)
	checkError(t, readResponse(t, reader), -32600, model.KindInvalidRequest)

	sendLine(t, conn, `{"jsonrpc":"2.0","id":"x","method":"nope"}`)
	resp = readResponse(t, reader)
	checkError(t, resp, -32601, model.KindMethodNotFound)
	if resp["id"] != "x" {
		t.Fatalf("id echo = %v", resp["id"])
	}

	sendLine(t, conn, `{"jsonrpc":"2.0","id":2,"method":"bots.get","params":{}}`)
	checkError(t, readResponse(t, reader), -32602, model.KindInvalidParams)

	sendLine(t, conn, `{"jsonrpc":"2.0","id":3,"method":"bots.get","params":{"id":"missing"}}`)
	checkError(t, readResponse(t, reader), -32001, model.KindBotNotFound)

	sendLine(t, conn, `{"jsonrpc":"2.0","id":4,"method":"messages.list","params":{"botId":"odela","limit":0}}`)
	checkError(t, readResponse(t, reader), -32602, model.KindInvalidParams)

	sendLine(t, conn, `{"jsonrpc":"2.0","id":5,"method":"bots.suggest","params":{"color":"blue"}}`)
	checkError(t, readResponse(t, reader), -32004, model.KindInvalidColor)
}

func TestRPCSubscribeStreamsEventsAndAllowsRequests(t *testing.T) {
	ts := startServer(t)
	conn, reader := dialServer(t, ts)

	sendLine(t, conn, `{"jsonrpc":"2.0","id":1,"method":"events.subscribe","params":{}}`)
	resp := readResponse(t, reader)
	if resp["error"] != nil {
		t.Fatalf("subscribe error: %v", resp)
	}
	result := resp["result"].(map[string]any)
	if result["subscribed"] != true {
		t.Fatalf("subscribe result = %v", result)
	}

	ts.hub.Publish(model.Event{
		Type:   model.EventBotStatus,
		TS:     "2026-01-01T00:00:00.000Z",
		BotID:  "odela",
		Status: nil,
		Reason: "no_status",
	})
	line := readLine(t, reader)
	if !strings.Contains(string(line), `"type":"bot.status"`) || !strings.Contains(string(line), `"status":null`) {
		t.Fatalf("event line = %s", line)
	}
	if strings.Contains(string(line), `"jsonrpc"`) {
		t.Fatalf("event line should not be a JSON-RPC envelope: %s", line)
	}

	// The subscribed connection can still issue JSON-RPC requests.
	sendLine(t, conn, `{"jsonrpc":"2.0","id":2,"method":"config.get","params":{}}`)
	cfgResp := readResponse(t, reader)
	if cfgResp["error"] != nil {
		t.Fatalf("config.get error: %v", cfgResp)
	}
	cfg := cfgResp["result"].(map[string]any)
	if cfg["default_agent"] != "pi" {
		t.Fatalf("config.get result = %v", cfg)
	}

	sendLine(t, conn, `{"jsonrpc":"2.0","id":3,"method":"events.subscribe","params":{}}`)
	checkError(t, readResponse(t, reader), -32600, model.KindInvalidRequest)

	// Shutting down closes the connection and ends Serve cleanly.
	ts.stop(t)
	if _, err := reader.ReadBytes('\n'); err == nil {
		// One buffered event is fine; keep reading until close.
		for {
			if _, err := reader.ReadBytes('\n'); err != nil {
				break
			}
		}
	}
}

func TestRPCEmptyBotsListReturnsArray(t *testing.T) {
	ts := startServer(t)
	conn, reader := dialServer(t, ts)
	sendLine(t, conn, `{"jsonrpc":"2.0","id":1,"method":"bots.list","params":{}}`)
	line := readLine(t, reader)
	if !strings.Contains(string(line), `"result":{"bots":[]}`) {
		t.Fatalf("empty bots.list response = %s", line)
	}
}
