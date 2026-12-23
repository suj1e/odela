// Package rpc serves odela's JSON-RPC 2.0 + NDJSON event protocol on the
// daemon's local socket.
package rpc

import (
	"context"
	"io"
	"log/slog"
	"net"
	"sync"

	"github.com/suj1e/odela/apps/core/internal/hub"
	"github.com/suj1e/odela/apps/core/internal/service"
)

// Server accepts local socket connections and dispatches JSON-RPC methods.
type Server struct {
	ln     net.Listener
	svc    *service.Service
	hub    *hub.Hub
	logger *slog.Logger

	mu     sync.Mutex
	conns  map[*conn]struct{}
	closed bool
	wg     sync.WaitGroup
}

// New builds a Server over an already-listening socket.
func New(ln net.Listener, svc *service.Service, h *hub.Hub, logger *slog.Logger) *Server {
	if logger == nil {
		logger = slog.New(slog.NewTextHandler(io.Discard, nil))
	}
	return &Server{ln: ln, svc: svc, hub: h, logger: logger, conns: make(map[*conn]struct{})}
}

// Serve accepts connections until ctx is cancelled or the listener fails.
func (s *Server) Serve(ctx context.Context) error {
	stop := make(chan struct{})
	defer close(stop)
	go func() {
		select {
		case <-ctx.Done():
			s.closeAll()
		case <-stop:
		}
	}()
	for {
		nc, err := s.ln.Accept()
		if err != nil {
			s.mu.Lock()
			closed := s.closed
			s.mu.Unlock()
			if closed || ctx.Err() != nil {
				s.wg.Wait()
				return nil
			}
			return err
		}
		c := &conn{nc: nc, server: s}
		s.mu.Lock()
		if s.closed {
			s.mu.Unlock()
			_ = nc.Close()
			continue
		}
		s.conns[c] = struct{}{}
		s.mu.Unlock()
		s.wg.Add(1)
		go func() {
			defer s.wg.Done()
			defer s.removeConn(c)
			s.serveConn(ctx, c)
		}()
	}
}

func (s *Server) removeConn(c *conn) {
	s.mu.Lock()
	delete(s.conns, c)
	s.mu.Unlock()
}

func (s *Server) closeAll() {
	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return
	}
	s.closed = true
	conns := make([]*conn, 0, len(s.conns))
	for c := range s.conns {
		conns = append(conns, c)
	}
	s.mu.Unlock()
	_ = s.ln.Close()
	for _, c := range conns {
		_ = c.nc.Close()
	}
}
