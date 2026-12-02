// Package remote exposes the workspace command/event protocol over HTTP and
// WebSocket on the loopback interface for the mobile relay.
//
// This slice is intentionally plaintext and LAN/relay-MVP only: there is no
// end-to-end encryption yet. The bearer token gates both transports; do not
// bind the listener beyond 127.0.0.1.
package remote

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"sync"
	"time"

	"github.com/suj1e/odela/apps/core/internal/transport"
)

// DefaultMaxRequestBytes caps one /rpc request body. It matches the local IPC
// frame budget: prompt snapshots legitimately carry tool payloads.
const DefaultMaxRequestBytes int64 = transport.LocalMaxFrameSize

// Config configures the remote gateway.
type Config struct {
	// Addr is the listener address. Tests may choose a port; production uses
	// 127.0.0.1:0.
	Addr string
	// InfoPath receives the atomic remote.json discovery record.
	InfoPath string
	// MaxRequestBytes caps /rpc request bodies. Zero uses the default.
	MaxRequestBytes int64
}

// Server is the loopback HTTP/WebSocket gateway. It shares the session
// manager hub with the local IPC transport.
type Server struct {
	hub      transport.Hub
	info     Info
	infoPath string
	maxBody  int64

	listener net.Listener
	http     *http.Server

	closeOnce sync.Once
}

// NewServer binds a loopback listener and writes remote.json. The token is
// generated once per run and never logged.
func NewServer(cfg Config, hub transport.Hub) (*Server, error) {
	if hub == nil {
		return nil, errors.New("remote: nil hub")
	}
	if cfg.InfoPath == "" {
		return nil, errors.New("remote: empty info path")
	}
	addr := cfg.Addr
	if addr == "" {
		addr = "127.0.0.1:0"
	}
	maxBody := cfg.MaxRequestBytes
	if maxBody <= 0 {
		maxBody = DefaultMaxRequestBytes
	}
	token, err := transport.GenerateToken()
	if err != nil {
		return nil, err
	}
	listener, err := net.Listen("tcp", addr)
	if err != nil {
		return nil, fmt.Errorf("remote: listen: %w", err)
	}
	tcpAddr, ok := listener.Addr().(*net.TCPAddr)
	if !ok {
		listener.Close()
		return nil, fmt.Errorf("remote: unexpected listener address %T", listener.Addr())
	}
	info := Info{
		Version:         InfoVersion,
		Port:            tcpAddr.Port,
		Token:           token,
		ProtocolVersion: ProtocolVersion,
	}
	if err := WriteInfo(cfg.InfoPath, info); err != nil {
		listener.Close()
		return nil, err
	}
	s := &Server{
		hub:      hub,
		info:     info,
		infoPath: cfg.InfoPath,
		maxBody:  maxBody,
		listener: listener,
	}
	s.http = &http.Server{
		Handler:           s.routes(),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	return s, nil
}

// Token returns the run token. Callers must not log it.
func (s *Server) Token() string { return s.info.Token }

// Addr returns the bound TCP address.
func (s *Server) Addr() string { return s.listener.Addr().String() }

// Port returns the bound TCP port.
func (s *Server) Port() int { return s.info.Port }

// URL returns the loopback base URL without the token.
func (s *Server) URL() string { return "http://" + s.Addr() }

// InfoPath returns the remote.json path.
func (s *Server) InfoPath() string { return s.infoPath }

// Serve runs the HTTP server until the context is cancelled or Close is called.
func (s *Server) Serve(ctx context.Context) error {
	stop := make(chan struct{})
	defer close(stop)
	go func() {
		select {
		case <-ctx.Done():
			_ = s.http.Close()
		case <-stop:
		}
	}()
	err := s.http.Serve(s.listener)
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}

// Close stops the listener and removes remote.json when it still carries this
// run's token.
func (s *Server) Close() error {
	var err error
	s.closeOnce.Do(func() {
		err = s.http.Close()
		if removeErr := removeInfo(s.infoPath, s.info.Token); removeErr != nil {
			err = errors.Join(err, removeErr)
		}
	})
	return err
}
