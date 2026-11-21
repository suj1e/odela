package transport

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"sync"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness/ndjson"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// ErrClientClosed is returned when the connection is gone.
var ErrClientClosed = errors.New("transport: client closed")

// Client is a local IPC client. Calls are correlated by command id and events
// are delivered on a separate channel.
type Client struct {
	conn   net.Conn
	writer *ndjson.Writer

	events chan protocol.Event
	closed chan struct{}

	mu      sync.Mutex
	pending map[string]chan protocol.Response
	err     error

	closeOnce sync.Once
}

// Dial connects to a core socket and authenticates with token.
func Dial(ctx context.Context, socketPath, token string) (*Client, error) {
	conn, err := dial(socketPath)
	if err != nil {
		return nil, err
	}
	if deadline, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(deadline)
	}
	writer := ndjson.NewWriter(conn, ndjson.DefaultMaxFrameSize)
	auth, err := json.Marshal(authFrame{Token: token, ProtocolVersion: string(protocol.V1)})
	if err != nil {
		conn.Close()
		return nil, err
	}
	if err := writer.WriteFrame(ctx, auth); err != nil {
		conn.Close()
		return nil, err
	}
	reader := ndjson.NewReader(conn, ndjson.DefaultMaxFrameSize)
	frame, err := reader.ReadFrame(ctx)
	if err != nil {
		conn.Close()
		return nil, err
	}
	var ack authAck
	if err := json.Unmarshal(frame, &ack); err != nil {
		conn.Close()
		return nil, err
	}
	if !ack.Ok {
		conn.Close()
		return nil, fmt.Errorf("transport: authentication failed: %s", ack.Error)
	}
	if ack.ProtocolVersion != string(protocol.V1) {
		conn.Close()
		return nil, fmt.Errorf("transport: unsupported protocol version %q", ack.ProtocolVersion)
	}
	_ = conn.SetDeadline(time.Time{})

	client := &Client{
		conn:    conn,
		writer:  writer,
		events:  make(chan protocol.Event, 256),
		closed:  make(chan struct{}),
		pending: make(map[string]chan protocol.Response),
	}
	go client.readLoop()
	return client, nil
}

// Call sends one command and waits for its response.
func (c *Client) Call(ctx context.Context, cmd protocol.Command) (protocol.Response, error) {
	payload, err := json.Marshal(cmd)
	if err != nil {
		return protocol.Response{}, err
	}
	var meta struct {
		Id string `json:"id"`
	}
	if err := json.Unmarshal(payload, &meta); err != nil {
		return protocol.Response{}, err
	}
	response := make(chan protocol.Response, 1)
	c.mu.Lock()
	select {
	case <-c.closed:
		err := c.err
		c.mu.Unlock()
		return protocol.Response{}, clientError(err)
	default:
	}
	c.pending[meta.Id] = response
	c.mu.Unlock()
	defer func() {
		c.mu.Lock()
		delete(c.pending, meta.Id)
		c.mu.Unlock()
	}()

	if err := c.writer.WriteFrame(ctx, payload); err != nil {
		return protocol.Response{}, err
	}
	select {
	case value := <-response:
		return value, nil
	case <-ctx.Done():
		return protocol.Response{}, ctx.Err()
	case <-c.closed:
		c.mu.Lock()
		err := c.err
		c.mu.Unlock()
		return protocol.Response{}, clientError(err)
	}
}

// Events returns the client event stream. It is closed when the connection
// ends; callers reconnect and use a snapshot to fill the gap.
func (c *Client) Events() <-chan protocol.Event { return c.events }

// Close disconnects the client.
func (c *Client) Close() error {
	c.shutdown(ErrClientClosed)
	return nil
}

func clientError(err error) error {
	if err == nil || errors.Is(err, ErrClientClosed) {
		return ErrClientClosed
	}
	return err
}

func (c *Client) shutdown(err error) {
	c.closeOnce.Do(func() {
		c.mu.Lock()
		c.err = err
		c.mu.Unlock()
		close(c.closed)
		c.conn.Close()
	})
}

func (c *Client) readLoop() {
	defer close(c.events)
	reader := ndjson.NewReader(c.conn, ndjson.DefaultMaxFrameSize)
	for {
		frame, err := reader.ReadFrame(context.Background())
		if err != nil {
			c.shutdown(err)
			return
		}
		var probe struct {
			Ok   *bool  `json:"ok"`
			Type string `json:"type"`
		}
		if err := json.Unmarshal(frame, &probe); err != nil {
			continue
		}
		switch {
		case probe.Ok != nil:
			var response protocol.Response
			if err := json.Unmarshal(frame, &response); err == nil {
				c.deliver(response)
			}
		case probe.Type != "":
			var event protocol.Event
			if err := event.UnmarshalJSON(frame); err != nil {
				continue
			}
			select {
			case c.events <- event:
			default:
				// Slow consumer: dropping is safe because seq + snapshot recover.
			}
		}
	}
}

func (c *Client) deliver(response protocol.Response) {
	c.mu.Lock()
	waiter := c.pending[response.Id]
	c.mu.Unlock()
	if waiter == nil {
		return
	}
	select {
	case waiter <- response:
	default:
	}
}
