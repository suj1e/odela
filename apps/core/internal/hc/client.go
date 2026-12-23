// Package hc is odela's thin typed adapter over herdr-core's official CLI
// API: `hc connect` speaks JSON-RPC 2.0 (line-delimited, schema via `hc schema`).
// It keeps one persistent request connection and one separate persistent
// events.subscribe connection, never forks per request, never parses CLI
// text output, and never touches herdr-core's socket or database directly.
package hc

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os/exec"
	"sync"
	"sync/atomic"
	"time"
)

const (
	defaultRequestTimeout = 10 * time.Second
	defaultSendTimeout    = 75 * time.Second
	defaultEventBackoff   = 100 * time.Millisecond
	defaultHeartbeat      = 45 * time.Second
	maxRequestBackoff     = 2 * time.Second
)

// Client is odela's single hc protocol client.
type Client struct {
	Path           string
	Timeout        time.Duration // unary calls other than terminal.send, default 10s
	SendTimeout    time.Duration // terminal.send, default 75s (hc send waits for drafts)
	EventBackoff   time.Duration // event reconnect base backoff, default 100ms
	Heartbeat      time.Duration // events stream idle timeout, default 45s
	RequestBackoff time.Duration // request connection failure/reconnect base, default 100ms

	mu         sync.Mutex
	closed     bool
	req        *requestConn
	reqBackoff time.Duration
	reqNext    time.Time
	nextID     uint64
}

// New returns a Client with production defaults.
func New(path string) *Client {
	if path == "" {
		path = "hc"
	}
	return &Client{
		Path:           path,
		Timeout:        defaultRequestTimeout,
		SendTimeout:    0, // 0 => max(Timeout, 75s)
		EventBackoff:   defaultEventBackoff,
		Heartbeat:      defaultHeartbeat,
		RequestBackoff: defaultEventBackoff,
	}
}

func (c *Client) path() string {
	if c.Path == "" {
		return "hc"
	}
	return c.Path
}

func (c *Client) timeoutFor(method string) time.Duration {
	if method == MethodTerminalSend {
		if c.SendTimeout > 0 {
			return c.SendTimeout
		}
		if c.Timeout > defaultSendTimeout {
			return c.Timeout
		}
		return defaultSendTimeout
	}
	if c.Timeout > 0 {
		return c.Timeout
	}
	return defaultRequestTimeout
}

func (c *Client) requestBackoffBase() time.Duration {
	if c.RequestBackoff > 0 {
		return c.RequestBackoff
	}
	return defaultEventBackoff
}

// Close terminates the persistent request connection and reaps its process.
func (c *Client) Close() error {
	c.mu.Lock()
	if c.closed {
		c.mu.Unlock()
		return nil
	}
	c.closed = true
	conn := c.req
	c.req = nil
	c.mu.Unlock()
	if conn != nil {
		conn.close()
		select {
		case <-conn.done:
		case <-time.After(2 * time.Second):
		}
	}
	return nil
}

func (c *Client) markHealthy(conn *requestConn) {
	c.mu.Lock()
	if c.req == conn {
		c.reqBackoff = c.requestBackoffBase()
	}
	c.mu.Unlock()
}

func (c *Client) superviseRequestConn(conn *requestConn) {
	<-conn.done
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.req != conn {
		return
	}
	c.req = nil
	if c.closed {
		return
	}
	delay := c.reqBackoff
	if delay <= 0 {
		delay = c.requestBackoffBase()
	}
	c.reqNext = time.Now().Add(delay)
	nextBackoff := delay * 2
	if nextBackoff > maxRequestBackoff {
		nextBackoff = maxRequestBackoff
	}
	c.reqBackoff = nextBackoff
}

func (c *Client) acquireRequestConn(ctx context.Context) (*requestConn, error) {
	for {
		c.mu.Lock()
		if c.closed {
			c.mu.Unlock()
			return nil, errors.New("hc client closed")
		}
		if c.req != nil {
			select {
			case <-c.req.done:
				c.req = nil
			default:
				conn := c.req
				c.mu.Unlock()
				return conn, nil
			}
		}
		if !c.reqNext.IsZero() {
			wait := time.Until(c.reqNext)
			if wait > 0 {
				c.mu.Unlock()
				timer := time.NewTimer(wait)
				select {
				case <-ctx.Done():
					timer.Stop()
					return nil, ctx.Err()
				case <-timer.C:
				}
				continue
			}
			c.reqNext = time.Time{}
		}
		conn, err := c.startRequestConn()
		if err != nil {
			delay := c.reqBackoff
			if delay <= 0 {
				delay = c.requestBackoffBase()
			}
			c.reqNext = time.Now().Add(delay)
			nextBackoff := delay * 2
			if nextBackoff > maxRequestBackoff {
				nextBackoff = maxRequestBackoff
			}
			c.reqBackoff = nextBackoff
			c.mu.Unlock()
			return nil, err
		}
		c.req = conn
		c.mu.Unlock()
		go c.superviseRequestConn(conn)
		return conn, nil
	}
}

// call performs one official JSON-RPC request over the persistent connection.
func (c *Client) call(ctx context.Context, method string, params any, dst any) error {
	callCtx, cancel := context.WithTimeout(ctx, c.timeoutFor(method))
	defer cancel()
	conn, err := c.acquireRequestConn(callCtx)
	if err != nil {
		return fmt.Errorf("hc %s: %w", method, err)
	}
	id := atomic.AddUint64(&c.nextID, 1)
	payload, err := buildRequest(id, method, params)
	if err != nil {
		return fmt.Errorf("hc %s: encode request: %w", method, err)
	}
	ch := make(chan rpcResult, 1)
	conn.register(id, ch)
	if err := conn.writeRequest(payload); err != nil {
		conn.removePending(id)
		conn.close()
		return fmt.Errorf("hc %s: write: %w", method, err)
	}
	select {
	case <-callCtx.Done():
		conn.removePending(id)
		return fmt.Errorf("hc %s: %w", method, callCtx.Err())
	case res := <-ch:
		c.markHealthy(conn)
		if res.err != nil {
			return fmt.Errorf("hc %s: %w", method, res.err)
		}
		if res.error != nil {
			return newAPIError(method, res.error)
		}
		if dst != nil && len(res.result) > 0 {
			if err := json.Unmarshal(res.result, dst); err != nil {
				return fmt.Errorf("hc %s: decode result: %w", method, err)
			}
		}
		return nil
	}
}

// make sure exec import stays used when hidewindow is behind build tags.
var _ = exec.Command
