package rpc

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net"
	"sync"

	"github.com/suj1e/odela/apps/core/internal/hub"
	"github.com/suj1e/odela/apps/core/internal/model"
)

type conn struct {
	nc     net.Conn
	server *Server

	writeMu    sync.Mutex
	pendingSub *hub.Subscription
	sub        *hub.Subscription
}

func (s *Server) serveConn(ctx context.Context, c *conn) {
	defer c.nc.Close()
	defer c.cleanupSubscriptions()

	reader := bufio.NewReader(c.nc)
	for {
		line, err := reader.ReadBytes('\n')
		if len(bytes.TrimSpace(line)) > 0 {
			c.handleLine(ctx, line)
		}
		if err != nil {
			if err != io.EOF {
				s.logger.Debug("rpc connection closed", "err", err)
			}
			return
		}
	}
}

func (c *conn) cleanupSubscriptions() {
	if c.pendingSub != nil {
		c.pendingSub.Close()
		c.pendingSub = nil
	}
	if c.sub != nil {
		c.sub.Close()
		c.sub = nil
	}
}

func (c *conn) subscribe() (any, *model.Error) {
	if c.sub != nil || c.pendingSub != nil {
		return nil, model.NewError(model.CodeInvalidRequest, model.KindInvalidRequest,
			"already subscribed on this connection")
	}
	sub := c.server.hub.Subscribe()
	c.pendingSub = sub
	return model.SubscribeResult{Subscribed: true}, nil
}

func (c *conn) handleLine(ctx context.Context, line []byte) {
	trimmed := bytes.TrimSpace(line)
	if !json.Valid(trimmed) {
		c.writeFailure(nullID(), model.NewError(model.CodeParseError, model.KindParseError, "invalid JSON"))
		return
	}
	var req request
	if err := json.Unmarshal(trimmed, &req); err != nil {
		c.writeFailure(nullID(), model.NewError(model.CodeInvalidRequest, model.KindInvalidRequest, "invalid request"))
		return
	}
	if req.JSONRPC != "2.0" || req.Method == "" || !validRequestID(req.ID) {
		id := nullID()
		if validRequestID(req.ID) {
			id = req.ID
		}
		c.writeFailure(id, model.NewError(model.CodeInvalidRequest, model.KindInvalidRequest, "invalid request"))
		return
	}
	result, appErr := c.dispatch(ctx, req.Method, req.Params)
	if appErr != nil {
		c.writeFailure(req.ID, appErr)
		return
	}
	if err := c.writeResult(req.ID, result); err != nil {
		if c.pendingSub != nil {
			c.pendingSub.Close()
			c.pendingSub = nil
		}
		_ = c.nc.Close()
		return
	}
	if c.pendingSub != nil {
		sub := c.pendingSub
		c.pendingSub = nil
		c.sub = sub
		c.startEventPump(ctx, sub)
	}
}

func (c *conn) writeFailure(id json.RawMessage, appErr *model.Error) {
	resp := response{JSONRPC: "2.0", ID: id, Error: newErrorObject(appErr)}
	if err := c.writeJSON(resp); err != nil {
		_ = c.nc.Close()
	}
}

func (c *conn) writeResult(id json.RawMessage, result any) error {
	return c.writeJSON(response{JSONRPC: "2.0", ID: id, Result: result})
}

func (c *conn) writeEvent(ev model.Event) error {
	data, err := json.Marshal(ev)
	if err != nil {
		return err
	}
	return c.writeLine(data)
}

func (c *conn) writeJSON(value any) error {
	data, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return c.writeLine(data)
}

func (c *conn) writeLine(data []byte) error {
	buf := append(data, '\n')
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	for len(buf) > 0 {
		n, err := c.nc.Write(buf)
		if err != nil {
			return err
		}
		buf = buf[n:]
	}
	return nil
}

func (c *conn) startEventPump(ctx context.Context, sub *hub.Subscription) {
	go func() {
		defer sub.Close()
		for {
			select {
			case <-ctx.Done():
				return
			case ev, ok := <-sub.C:
				if !ok {
					// Hub dropped a slow subscriber: force a reconnect.
					_ = c.nc.Close()
					return
				}
				if err := c.writeEvent(ev); err != nil {
					_ = c.nc.Close()
					return
				}
			}
		}
	}()
}
