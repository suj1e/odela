package client

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"sync"
	"sync/atomic"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// SocketClient speaks core's JSONL workspace protocol over the user-local
// socket of ADR-0006. It authenticates with the 0600 token, correlates
// responses by command id and streams events separately.
type SocketClient struct {
	conn   net.Conn
	reader *bufio.Reader

	events chan protocol.Event

	mu        sync.Mutex
	writeMu   sync.Mutex
	status    CoreStatus
	sessionID string
	pending   map[string]chan protocol.Response
	observers []func(protocol.Event)
	nextID    atomic.Int64
	closeOnce sync.Once
}

type authFrame struct {
	Token           string `json:"token"`
	ProtocolVersion string `json:"protocolVersion"`
}

type authAck struct {
	Ok              bool   `json:"ok"`
	ProtocolVersion string `json:"protocolVersion,omitempty"`
	Error           string `json:"error,omitempty"`
}

// Connect dials core's socket, authenticates, and starts reading frames.
// sessionID is the session Snapshot asks for; it may be empty until Attach.
func Connect(ctx context.Context, sessionID string) (*SocketClient, error) {
	c := &SocketClient{
		events:    make(chan protocol.Event, 256),
		sessionID: sessionID,
		pending:   make(map[string]chan protocol.Response),
	}
	c.mu.Lock()
	c.status = CoreStatus{State: StateConnecting}
	c.mu.Unlock()
	if err := c.dial(ctx); err != nil {
		return nil, err
	}
	return c, nil
}

// Attach sets the session Snapshot requests.
func (c *SocketClient) Attach(sessionID string) {
	c.mu.Lock()
	c.sessionID = sessionID
	c.mu.Unlock()
}

func (c *SocketClient) dial(ctx context.Context) error {
	socket, err := SocketPath()
	if err != nil {
		return err
	}
	token, err := ReadToken()
	if err != nil {
		return err
	}
	conn, err := dialSocket(ctx, socket)
	if err != nil {
		c.setStatus(CoreStatus{State: StateDisconnected, Endpoint: socket, Err: err.Error()})
		return fmt.Errorf("client: dial core socket %s: %w", socket, err)
	}
	if deadline, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(deadline)
	} else {
		_ = conn.SetDeadline(time.Now().Add(10 * time.Second))
	}
	reader := bufio.NewReader(conn)
	if err := writeJSON(conn, authFrame{Token: token, ProtocolVersion: string(protocol.V1)}); err != nil {
		conn.Close()
		return fmt.Errorf("client: authenticate: %w", err)
	}
	line, err := reader.ReadBytes('\n')
	if err != nil {
		conn.Close()
		return fmt.Errorf("client: read auth ack: %w", err)
	}
	var ack authAck
	if err := json.Unmarshal(line, &ack); err != nil {
		conn.Close()
		return fmt.Errorf("client: decode auth ack: %w", err)
	}
	if !ack.Ok {
		conn.Close()
		return fmt.Errorf("client: authentication rejected: %s", ack.Error)
	}
	_ = conn.SetDeadline(time.Time{})
	c.mu.Lock()
	c.conn = conn
	c.reader = reader
	c.status = CoreStatus{State: StateConnected, Endpoint: socket}
	c.mu.Unlock()
	go c.read()
	return nil
}

// Send writes one command frame as a JSON line.
func (c *SocketClient) Send(ctx context.Context, cmd protocol.Command) error {
	payload, err := json.Marshal(cmd)
	if err != nil {
		return fmt.Errorf("client: encode command: %w", err)
	}
	c.mu.Lock()
	conn := c.conn
	c.mu.Unlock()
	if conn == nil {
		return errors.New("client: not connected")
	}
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	// A deadline belongs to this call only: leaving it behind makes a later
	// Send with an expired deadline fail instantly.
	if deadline, ok := ctx.Deadline(); ok {
		_ = conn.SetWriteDeadline(deadline)
	} else {
		_ = conn.SetWriteDeadline(time.Time{})
	}
	defer conn.SetWriteDeadline(time.Time{})
	if _, err := conn.Write(append(payload, '\n')); err != nil {
		c.setStatus(CoreStatus{State: StateDisconnected, Endpoint: c.Status().Endpoint, Err: err.Error()})
		return err
	}
	return nil
}

// Events returns the ordered event stream. It stays open across reconnects.
func (c *SocketClient) Events() <-chan protocol.Event { return c.events }

// Open starts a new core session and attaches the client to it. It is the
// real-client counterpart of the fake's fixed session.
func (c *SocketClient) OpenSession(ctx context.Context, harnessID protocol.HarnessId, cwd, approvalMode string) (protocol.SessionSnapshot, error) {
	return c.openSession(ctx, harnessID, cwd, nil, approvalMode)
}

// OpenSessionFile resumes an existing harness session from its native file.
// Core reuses the record when the file is already known.
func (c *SocketClient) OpenSessionFile(ctx context.Context, harnessID protocol.HarnessId, cwd, sessionFile string) (protocol.SessionSnapshot, error) {
	if sessionFile == "" {
		return protocol.SessionSnapshot{}, errors.New("client: empty session file")
	}
	return c.openSession(ctx, harnessID, cwd, &sessionFile, "")
}

func (c *SocketClient) openSession(ctx context.Context, harnessID protocol.HarnessId, cwd string, sessionFile *string, approvalMode string) (protocol.SessionSnapshot, error) {
	var cmd protocol.Command
	id := fmt.Sprintf("open-%d", c.nextID.Add(1))
	if err := cmd.FromCommandSessionOpen(protocol.CommandSessionOpen{
		Id:              id,
		ProtocolVersion: protocol.V1,
		HarnessId:       harnessID,
		Cwd:             cwd,
		SessionFile:     sessionFile,
		ApprovalMode:    approvalModePtr(approvalMode),
		Type:            protocol.CommandTypeSessionOpen,
	}); err != nil {
		return protocol.SessionSnapshot{}, err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return protocol.SessionSnapshot{}, err
	}
	if !response.Ok || response.Result == nil {
		if response.Error != nil {
			return protocol.SessionSnapshot{}, fmt.Errorf("client: open session: %s", response.Error.Message)
		}
		return protocol.SessionSnapshot{}, errors.New("client: open session failed")
	}
	raw, err := json.Marshal((*response.Result)["snapshot"])
	if err != nil {
		return protocol.SessionSnapshot{}, err
	}
	var snapshot protocol.SessionSnapshot
	if err := json.Unmarshal(raw, &snapshot); err != nil {
		return protocol.SessionSnapshot{}, fmt.Errorf("client: decode snapshot: %w", err)
	}
	c.Attach(snapshot.Session.Id)
	return snapshot, nil
}

// Snapshot asks core for the session's resumable state. Core returns it in the
// session.get response; it is also safe to call after Reconnect.
func (c *SocketClient) Snapshot(ctx context.Context) (protocol.EventSessionSnapshot, error) {
	c.mu.Lock()
	sessionID := c.sessionID
	c.mu.Unlock()
	if sessionID == "" {
		return protocol.EventSessionSnapshot{}, errors.New("client: no session attached")
	}
	var cmd protocol.Command
	id := fmt.Sprintf("snapshot-%d", c.nextID.Add(1))
	if err := cmd.FromCommandSessionGet(protocol.CommandSessionGet{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeSessionGet,
	}); err != nil {
		return protocol.EventSessionSnapshot{}, err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return protocol.EventSessionSnapshot{}, err
	}
	if !response.Ok || response.Result == nil {
		if response.Error != nil {
			return protocol.EventSessionSnapshot{}, fmt.Errorf("client: snapshot: %s", response.Error.Message)
		}
		return protocol.EventSessionSnapshot{}, errors.New("client: snapshot failed")
	}
	raw, err := json.Marshal((*response.Result)["snapshot"])
	if err != nil {
		return protocol.EventSessionSnapshot{}, err
	}
	var snapshot protocol.SessionSnapshot
	if err := json.Unmarshal(raw, &snapshot); err != nil {
		return protocol.EventSessionSnapshot{}, fmt.Errorf("client: decode snapshot: %w", err)
	}
	return protocol.EventSessionSnapshot{
		ProtocolVersion: protocol.V1,
		Seq:             snapshot.Seq,
		SessionId:       sessionID,
		Snapshot:        snapshot,
		Type:            protocol.EventTypeSessionSnapshot,
	}, nil
}

func (c *SocketClient) call(ctx context.Context, id string, cmd protocol.Command) (protocol.Response, error) {
	response := make(chan protocol.Response, 1)
	c.mu.Lock()
	c.pending[id] = response
	c.mu.Unlock()
	defer func() {
		c.mu.Lock()
		delete(c.pending, id)
		c.mu.Unlock()
	}()
	if err := c.Send(ctx, cmd); err != nil {
		return protocol.Response{}, err
	}
	select {
	case value := <-response:
		return value, nil
	case <-ctx.Done():
		return protocol.Response{}, ctx.Err()
	}
}

// Reconnect closes the current socket and dials it again, keeping the event
// stream. The first event after attach is session.snapshot.
func (c *SocketClient) Reconnect(ctx context.Context) error {
	c.mu.Lock()
	conn := c.conn
	c.conn = nil
	c.mu.Unlock()
	if conn != nil {
		_ = conn.Close()
	}
	c.setStatus(CoreStatus{State: StateConnecting, Endpoint: c.Status().Endpoint})
	return c.dial(ctx)
}

// Status reports the transport's last known state.
func (c *SocketClient) Status() CoreStatus {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.status
}

func (c *SocketClient) setStatus(status CoreStatus) {
	c.mu.Lock()
	c.status = status
	c.mu.Unlock()
}

// Close closes the socket.
func (c *SocketClient) Close() error {
	var err error
	c.closeOnce.Do(func() {
		c.mu.Lock()
		if c.conn != nil {
			err = c.conn.Close()
			c.conn = nil
		}
		c.status = CoreStatus{State: StateDisconnected, Endpoint: c.status.Endpoint}
		c.mu.Unlock()
	})
	return err
}

func (c *SocketClient) read() {
	c.mu.Lock()
	reader := c.reader
	conn := c.conn
	c.mu.Unlock()
	if reader == nil || conn == nil {
		return
	}
	for {
		line, err := reader.ReadBytes('\n')
		if len(line) > 0 {
			c.dispatch(line)
		}
		if err != nil {
			c.mu.Lock()
			if c.conn == conn {
				c.status = CoreStatus{State: StateDisconnected, Endpoint: c.status.Endpoint}
				if !errors.Is(err, io.EOF) {
					c.status.Err = err.Error()
				}
			}
			c.mu.Unlock()
			return
		}
	}
}

func (c *SocketClient) dispatch(line []byte) {
	var probe struct {
		Id   string `json:"id"`
		Ok   *bool  `json:"ok"`
		Type string `json:"type"`
	}
	if err := json.Unmarshal(line, &probe); err != nil {
		return
	}
	switch {
	case probe.Ok != nil:
		var response protocol.Response
		if err := json.Unmarshal(line, &response); err != nil {
			return
		}
		c.mu.Lock()
		pending := c.pending[probe.Id]
		c.mu.Unlock()
		if pending != nil {
			select {
			case pending <- response:
			default:
			}
		}
	case probe.Type != "":
		var event protocol.Event
		if err := json.Unmarshal(line, &event); err != nil {
			return
		}
		c.notifyObservers(event)
		select {
		case c.events <- event:
		default:
			// Drop while the UI is behind; reconnect's snapshot repairs it.
		}
	}
}

// ObserveEvents registers a read-only observer. Observers run on the reader
// goroutine before the event reaches the chat channel, so they must not block.
func (c *SocketClient) ObserveEvents(fn func(protocol.Event)) {
	if fn == nil {
		return
	}
	c.mu.Lock()
	c.observers = append(c.observers, fn)
	c.mu.Unlock()
}

func (c *SocketClient) notifyObservers(event protocol.Event) {
	c.mu.Lock()
	observers := append([]func(protocol.Event){}, c.observers...)
	c.mu.Unlock()
	for _, observe := range observers {
		observe(event)
	}
}

func writeJSON(w io.Writer, value any) error {
	payload, err := json.Marshal(value)
	if err != nil {
		return err
	}
	_, err = w.Write(append(payload, '\n'))
	return err
}

func approvalModePtr(mode string) *string {
	if mode == "" {
		return nil
	}
	return &mode
}

// SubagentTranscript is one window into a child agent's transcript.
type SubagentTranscript struct {
	Messages []protocol.Message
	NextByte int
}

// SubagentMessages reads a child transcript page from core.
func (c *SocketClient) SubagentMessages(ctx context.Context, subagentID, sessionFile string, fromByte int) (SubagentTranscript, error) {
	var cmd protocol.Command
	id := fmt.Sprintf("subagent-messages-%d", c.nextID.Add(1))
	var file *string
	if sessionFile != "" {
		file = &sessionFile
	}
	if err := cmd.FromCommandSubagentMessages(protocol.CommandSubagentMessages{
		Id: id, ProtocolVersion: protocol.V1, SessionId: c.sessionID,
		SubagentId: subagentID, SessionFile: file, FromByte: &fromByte,
		Type: protocol.CommandTypeSubagentMessages,
	}); err != nil {
		return SubagentTranscript{}, err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return SubagentTranscript{}, err
	}
	if !response.Ok || response.Result == nil {
		if response.Error != nil && response.Error.Message != "" {
			return SubagentTranscript{}, errors.New(response.Error.Message)
		}
		return SubagentTranscript{}, errors.New("client: subagent transcript failed")
	}
	raw, err := json.Marshal((*response.Result)["messages"])
	if err != nil {
		return SubagentTranscript{}, err
	}
	var messages []protocol.Message
	if err := json.Unmarshal(raw, &messages); err != nil {
		return SubagentTranscript{}, err
	}
	next, _ := (*response.Result)["nextByte"].(float64)
	return SubagentTranscript{Messages: messages, NextByte: int(next)}, nil
}

// PredictWord asks core for the next-word suffix from the live harness.
func (c *SocketClient) PredictWord(ctx context.Context, text string, cursor int) (string, error) {
	var cmd protocol.Command
	id := fmt.Sprintf("predict-%d", c.nextID.Add(1))
	if err := cmd.FromCommandPredictWord(protocol.CommandPredictWord{
		Id: id, ProtocolVersion: protocol.V1, SessionId: c.sessionID,
		Text: text, Cursor: cursor, Type: protocol.CommandTypePredictWord,
	}); err != nil {
		return "", err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return "", err
	}
	if !response.Ok || response.Result == nil {
		return "", errors.New("client: prediction failed")
	}
	suffix, _ := (*response.Result)["suffix"].(string)
	return suffix, nil
}
