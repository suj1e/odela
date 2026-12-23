package daemon_test

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"net"
	"strconv"
	"sync"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/model"
	"github.com/suj1e/odela/apps/core/internal/socket"
)

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    struct {
		Kind string `json:"kind"`
	} `json:"data"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  json.RawMessage `json:"result"`
	Error   *rpcError       `json:"error"`
}

type rpcClient struct {
	conn    net.Conn
	reader  *bufio.Reader
	mu      sync.Mutex
	nextID  int
	Timeout time.Duration
}

func newRPCClient(t *testing.T, socketPath string) *rpcClient {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	conn, err := socket.Dial(ctx, socketPath)
	if err != nil {
		t.Fatalf("dial socket: %v", err)
	}
	return &rpcClient{conn: conn, reader: bufio.NewReader(conn)}
}

func (c *rpcClient) close() { _ = c.conn.Close() }

func (c *rpcClient) request(t *testing.T, method string, params any) rpcResponse {
	t.Helper()
	c.mu.Lock()
	defer c.mu.Unlock()
	c.nextID++
	if params == nil {
		params = map[string]any{}
	}
	data, err := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": c.nextID, "method": method, "params": params})
	if err != nil {
		t.Fatalf("marshal request: %v", err)
	}
	timeout := c.Timeout
	if timeout <= 0 {
		timeout = 5 * time.Second
	}
	if err := c.conn.SetDeadline(time.Now().Add(timeout)); err != nil {
		t.Fatalf("SetDeadline: %v", err)
	}
	if _, err := c.conn.Write(append(data, '\n')); err != nil {
		t.Fatalf("write request: %v", err)
	}
	for {
		line, err := c.reader.ReadBytes('\n')
		if err != nil {
			t.Fatalf("read response to %s: %v", method, err)
		}
		trimmed := bytes.TrimSpace(line)
		if len(trimmed) == 0 {
			continue
		}
		var probe struct {
			Type string          `json:"type"`
			ID   json.RawMessage `json:"id"`
		}
		if json.Unmarshal(trimmed, &probe) != nil || probe.Type != "" {
			continue
		}
		var resp rpcResponse
		if err := json.Unmarshal(trimmed, &resp); err != nil {
			t.Fatalf("decode response: %v (%s)", err, line)
		}
		if string(resp.ID) != strconv.Itoa(c.nextID) {
			t.Fatalf("response id %s, want %d", resp.ID, c.nextID)
		}
		return resp
	}
}

func (c *rpcClient) call(t *testing.T, method string, params any) rpcResponse {
	t.Helper()
	resp := c.request(t, method, params)
	if resp.Error != nil {
		t.Fatalf("%s returned error %d %s: %s", method, resp.Error.Code, resp.Error.Data.Kind, resp.Error.Message)
	}
	return resp
}

func (c *rpcClient) mustResult(t *testing.T, method string, params any, dst any) {
	t.Helper()
	resp := c.call(t, method, params)
	if dst != nil {
		if err := json.Unmarshal(resp.Result, dst); err != nil {
			t.Fatalf("decode %s result: %v (%s)", method, err, resp.Result)
		}
	}
}

func (c *rpcClient) expectError(t *testing.T, method string, params any, code int, kind string) {
	t.Helper()
	resp := c.request(t, method, params)
	if resp.Error == nil {
		t.Fatalf("%s: expected error %d %s, got result %s", method, code, kind, resp.Result)
	}
	if resp.Error.Code != code || resp.Error.Data.Kind != kind {
		t.Fatalf("%s: error = %d %s (%s), want %d %s", method, resp.Error.Code, resp.Error.Data.Kind, resp.Error.Message, code, kind)
	}
}

type wireEvent struct {
	Type              string          `json:"type"`
	TS                string          `json:"ts"`
	BotID             string          `json:"botId"`
	Message           *model.Message  `json:"message"`
	Bot               *model.Bot      `json:"bot"`
	QuestionID        string          `json:"questionId"`
	Status            json.RawMessage `json:"status"`
	Reason            string          `json:"reason"`
	UnreadCount       int             `json:"unreadCount"`
	LastReadMessageID json.RawMessage `json:"lastReadMessageId"`
}

type eventStream struct {
	conn   net.Conn
	events chan wireEvent
	done   chan struct{}
	once   sync.Once
}

func subscribeEvents(t *testing.T, socketPath string) *eventStream {
	t.Helper()
	client := newRPCClient(t, socketPath)
	var res model.SubscribeResult
	resp := client.request(t, "events.subscribe", map[string]any{})
	if resp.Error != nil {
		t.Fatalf("events.subscribe error: %+v", resp.Error)
	}
	if err := json.Unmarshal(resp.Result, &res); err != nil || !res.Subscribed {
		t.Fatalf("subscribe result = %s, err=%v", resp.Result, err)
	}
	_ = client.conn.SetDeadline(time.Time{})
	es := &eventStream{conn: client.conn, events: make(chan wireEvent, 256), done: make(chan struct{})}
	go func() {
		defer close(es.events)
		for {
			line, err := client.reader.ReadBytes('\n')
			if err != nil {
				return
			}
			trimmed := bytes.TrimSpace(line)
			if len(trimmed) == 0 {
				continue
			}
			var ev wireEvent
			if err := json.Unmarshal(trimmed, &ev); err != nil {
				continue
			}
			select {
			case es.events <- ev:
			case <-es.done:
				return
			}
		}
	}()
	t.Cleanup(func() {
		es.once.Do(func() {
			close(es.done)
			_ = es.conn.Close()
		})
	})
	return es
}

func (es *eventStream) waitFor(t *testing.T, timeout time.Duration, match func(wireEvent) bool) wireEvent {
	t.Helper()
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	for {
		select {
		case ev, ok := <-es.events:
			if !ok {
				t.Fatalf("event stream closed before expected event")
			}
			if match(ev) {
				return ev
			}
		case <-timer.C:
			t.Fatalf("timed out waiting for event")
		}
	}
}

func statusText(ev wireEvent) string {
	if len(ev.Status) == 0 {
		return "absent"
	}
	return string(ev.Status)
}
