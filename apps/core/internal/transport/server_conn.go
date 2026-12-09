package transport

import (
	"context"
	"encoding/json"
	"net"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness/ndjson"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

type authFrame struct {
	Token           string `json:"token"`
	ProtocolVersion string `json:"protocolVersion"`
}

type authAck struct {
	Ok              bool   `json:"ok"`
	ProtocolVersion string `json:"protocolVersion,omitempty"`
	Version         string `json:"version,omitempty"`
	Error           string `json:"error,omitempty"`
}

// handle authenticates one connection, then serves commands and pushed events.
func (s *Server) handle(parent context.Context, conn net.Conn) {
	defer s.untrack(conn)
	defer conn.Close()
	ctx, cancel := context.WithCancel(parent)
	defer cancel()
	go func() {
		select {
		case <-ctx.Done():
		case <-s.done:
		}
		conn.Close()
	}()

	reader := ndjson.NewReader(conn, s.maxFrame)
	writer := ndjson.NewWriter(conn, s.maxFrame)
	if !s.authenticate(ctx, conn, reader, writer) {
		return
	}

	send := make(chan []byte, 256)
	go writeLoop(ctx, cancel, writer, send)

	events, unsubscribe := s.hub.SubscribeEvents(ctx)
	defer unsubscribe()
	go pushEvents(ctx, events, send, cancel)

	for {
		frame, err := reader.ReadFrame(ctx)
		if err != nil {
			return
		}
		var cmd protocol.Command
		if err := json.Unmarshal(frame, &cmd); err != nil {
			sendResponse(ctx, send, badRequest("invalid command frame"))
			continue
		}
		if runsAsync(cmd) {
			go func(cmd protocol.Command) {
				sendResponse(ctx, send, s.hub.Handle(ctx, cmd))
			}(cmd)
			continue
		}
		sendResponse(ctx, send, s.hub.Handle(ctx, cmd))
	}
}

// runsAsync keeps a long harness shell run from blocking the connection read
// loop. Every other command stays ordered; in particular a shell abort can be
// handled while its matching run is still executing.
func runsAsync(cmd protocol.Command) bool {
	disc, err := cmd.Discriminator()
	if err != nil || disc != string(protocol.CommandTypeSessionShell) {
		return false
	}
	value, err := cmd.AsCommandSessionShell()
	return err == nil && value.Op == protocol.SessionShellRun
}

func (s *Server) authenticate(ctx context.Context, conn net.Conn, reader *ndjson.Reader, writer *ndjson.Writer) bool {
	_ = conn.SetReadDeadline(time.Now().Add(10 * time.Second))
	frame, err := reader.ReadFrame(ctx)
	_ = conn.SetReadDeadline(time.Time{})
	if err != nil {
		return false
	}
	var auth authFrame
	if err := json.Unmarshal(frame, &auth); err != nil || auth.ProtocolVersion != string(protocol.V1) || !tokensEqual(auth.Token, s.token) {
		_ = writeAck(writer, authAck{Ok: false, Error: "unauthorized"})
		return false
	}
	return writeAck(writer, authAck{
		Ok:              true,
		ProtocolVersion: string(protocol.V1),
		Version:         s.version,
	}) == nil
}

func writeAck(writer *ndjson.Writer, ack authAck) error {
	payload, err := json.Marshal(ack)
	if err != nil {
		return err
	}
	return writer.WriteFrame(context.Background(), payload)
}

func badRequest(message string) protocol.Response {
	return protocol.Response{
		Ok:              false,
		ProtocolVersion: protocol.V1,
		Error:           &protocol.Error{Code: protocol.ErrorCodeBadRequest, Message: message},
	}
}

func sendResponse(ctx context.Context, send chan<- []byte, response protocol.Response) {
	payload, err := json.Marshal(response)
	if err != nil {
		return
	}
	select {
	case send <- payload:
	case <-ctx.Done():
	}
}

func writeLoop(ctx context.Context, cancel context.CancelFunc, writer *ndjson.Writer, send <-chan []byte) {
	for {
		select {
		case <-ctx.Done():
			return
		case frame := <-send:
			if err := writer.WriteFrame(ctx, frame); err != nil {
				// Without closing the connection the peer waits for a response
				// that can never arrive; fail it now so it can reconnect.
				cancel()
				return
			}
		}
	}
}

// pushEvents marshals events outside the writer loop. A client whose queue is
// full is disconnected so it reconnects with a snapshot instead of blocking
// the harness.
func pushEvents(ctx context.Context, events <-chan protocol.Event, send chan<- []byte, cancel context.CancelFunc) {
	for {
		select {
		case <-ctx.Done():
			return
		case event, ok := <-events:
			if !ok {
				cancel()
				return
			}
			payload, err := json.Marshal(event)
			if err != nil {
				continue
			}
			select {
			case send <- payload:
			default:
				cancel()
				return
			}
		}
	}
}
