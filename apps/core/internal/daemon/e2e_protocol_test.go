package daemon_test

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/daemon"
	"github.com/suj1e/odela/apps/core/internal/model"
	"github.com/suj1e/odela/apps/core/internal/socket"
)

func jsonMarshalIndent(v any) ([]byte, error) {
	data, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return nil, err
	}
	return append(data, '\n'), nil
}

type rawConn struct {
	conn interface {
		SetDeadline(time.Time) error
		Write([]byte) (int, error)
		Close() error
	}
	reader *bufio.Reader
}

func (r *rawConn) SetDeadline(t time.Time) error { return r.conn.SetDeadline(t) }
func (r *rawConn) Write(p []byte) (int, error)   { return r.conn.Write(p) }
func (r *rawConn) ReadBytes(d byte) ([]byte, error) {
	return r.reader.ReadBytes(d)
}
func (r *rawConn) Close() error { return r.conn.Close() }

func rawRPC(t *testing.T, conn *rawConn, line string) map[string]any {
	t.Helper()
	if err := conn.SetDeadline(time.Now().Add(3 * time.Second)); err != nil {
		t.Fatalf("SetDeadline: %v", err)
	}
	if _, err := conn.Write([]byte(line + "\n")); err != nil {
		t.Fatalf("write raw: %v", err)
	}
	for {
		data, err := conn.ReadBytes('\n')
		if err != nil {
			t.Fatalf("read raw: %v", err)
		}
		trimmed := bytes.TrimSpace(data)
		if len(trimmed) == 0 {
			continue
		}
		var out map[string]any
		if err := json.Unmarshal(trimmed, &out); err != nil {
			t.Fatalf("decode raw response: %v (%s)", err, data)
		}
		if _, isEvent := out["type"]; isEvent {
			continue
		}
		return out
	}
}

func assertRPCError(t *testing.T, resp map[string]any, code int, kind string) {
	t.Helper()
	errObj, ok := resp["error"].(map[string]any)
	if !ok {
		t.Fatalf("expected error response, got %v", resp)
	}
	if int(errObj["code"].(float64)) != code {
		t.Fatalf("error code = %v, want %d (%v)", errObj["code"], code, resp)
	}
	data, _ := errObj["data"].(map[string]any)
	if data["kind"] != kind {
		t.Fatalf("error kind = %v, want %s", data["kind"], kind)
	}
}

func TestE2EJSONRPCProtocolAndSingleInstance(t *testing.T) {
	f := newFixture(t)
	f.start(t)

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	conn, err := socket.Dial(ctx, f.socketPath)
	cancel()
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	rc := &rawConn{conn: conn, reader: bufio.NewReader(conn)}
	defer rc.Close()

	resp := rawRPC(t, rc, `{bad`)
	assertRPCError(t, resp, -32700, model.KindParseError)
	if resp["id"] != nil {
		t.Fatalf("parse error id = %v, want null", resp["id"])
	}
	resp = rawRPC(t, rc, `{"jsonrpc":"1.0","id":1,"method":"bots.list"}`)
	assertRPCError(t, resp, -32600, model.KindInvalidRequest)
	if resp["id"] != float64(1) {
		t.Fatalf("invalid request id = %v, want 1", resp["id"])
	}
	resp = rawRPC(t, rc, `{"jsonrpc":"2.0","method":"bots.list"}`)
	assertRPCError(t, resp, -32600, model.KindInvalidRequest)
	if resp["id"] != nil {
		t.Fatalf("missing id response id = %v, want null", resp["id"])
	}
	resp = rawRPC(t, rc, `{"jsonrpc":"2.0","id":"abc","method":"does.not.exist"}`)
	assertRPCError(t, resp, -32601, model.KindMethodNotFound)
	if resp["id"] != "abc" {
		t.Fatalf("string id = %v", resp["id"])
	}
	resp = rawRPC(t, rc, `{"jsonrpc":"2.0","id":2,"method":"bots.get","params":{}}`)
	assertRPCError(t, resp, -32602, model.KindInvalidParams)
	resp = rawRPC(t, rc, `{"jsonrpc":"2.0","id":3,"method":"bots.get","params":{"id":"../evil"}}`)
	assertRPCError(t, resp, -32602, model.KindInvalidParams)
	resp = rawRPC(t, rc, `{"jsonrpc":"2.0","id":4,"method":"bots.get","params":{"id":"nope"}}`)
	assertRPCError(t, resp, -32001, model.KindBotNotFound)
	resp = rawRPC(t, rc, `{"jsonrpc":"2.0","id":5,"method":"messages.list","params":{"botId":"odela","limit":0}}`)
	assertRPCError(t, resp, -32602, model.KindInvalidParams)
	resp = rawRPC(t, rc, `{"jsonrpc":"2.0","id":6,"method":"bots.suggest","params":{"color":"blue"}}`)
	assertRPCError(t, resp, -32004, model.KindInvalidColor)

	sub := newRPCClient(t, f.socketPath)
	defer sub.close()
	var subRes model.SubscribeResult
	if err := json.Unmarshal(sub.call(t, "events.subscribe", nil).Result, &subRes); err != nil || !subRes.Subscribed {
		t.Fatalf("subscribe result = %+v, err=%v", subRes, err)
	}
	dup := sub.request(t, "events.subscribe", nil)
	if dup.Error == nil || dup.Error.Code != -32600 || dup.Error.Data.Kind != model.KindInvalidRequest {
		t.Fatalf("duplicate subscribe response = %+v", dup.Error)
	}

	errCh := make(chan error, 1)
	go func() { errCh <- daemon.Run(context.Background(), f.options()) }()
	select {
	case secondErr := <-errCh:
		if secondErr == nil || !strings.Contains(secondErr.Error(), "already running") {
			t.Fatalf("second daemon error = %v", secondErr)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("second daemon did not fail on instance lock")
	}
	check := newRPCClient(t, f.socketPath)
	defer check.close()
	var list model.ListBotsResult
	check.mustResult(t, "bots.list", nil, &list)
	if len(list.Bots) != 1 || list.Bots[0].ID != "odela" {
		t.Fatalf("first daemon disturbed: %+v", list.Bots)
	}
}
