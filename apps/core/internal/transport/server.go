// Package transport implements the local JSONL IPC between core and workspace
// clients: Unix socket server, token auth, request/response by id and pushed
// events. It knows nothing about sessions.
package transport

import (
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"sync"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// Hub is the session-facing side of the gateway.
type Hub interface {
	// Handle executes one command and returns its response envelope.
	Handle(ctx context.Context, cmd protocol.Command) protocol.Response
	// SubscribeEvents streams live events for all sessions.
	SubscribeEvents(ctx context.Context) (<-chan protocol.Event, func())
}

// LocalMaxFrameSize caps one local IPC frame. Snapshots carry the complete
// transcript and tool payloads, so they can legitimately exceed the 1 MiB
// harness frame limit. OMP v2 can reassemble a 64 MiB logical frame; the extra
// headroom covers the workspace event envelope around it.
const LocalMaxFrameSize = 72 << 20

// Config configures the local server.
type Config struct {
	SocketPath string
	TokenPath  string
	MaxFrame   int
	Version    string
}

// Server is a local IPC listener.
type Server struct {
	socketPath string
	tokenPath  string
	token      string
	maxFrame   int
	version    string
	hub        Hub
	listener   net.Listener

	closeOnce sync.Once
	done      chan struct{}

	mu    sync.Mutex
	conns map[net.Conn]struct{}
}

// NewServer binds the socket and writes a fresh 0600 token file.
func NewServer(cfg Config, hub Hub) (*Server, error) {
	if hub == nil {
		return nil, errors.New("transport: nil hub")
	}
	socketPath := cfg.SocketPath
	if socketPath == "" {
		var err error
		if socketPath, err = DefaultSocketPath(); err != nil {
			return nil, err
		}
	}
	tokenPath := cfg.TokenPath
	if tokenPath == "" {
		var err error
		if tokenPath, err = DefaultTokenPath(); err != nil {
			return nil, err
		}
	}
	maxFrame := cfg.MaxFrame
	if maxFrame <= 0 {
		maxFrame = LocalMaxFrameSize
	}
	if err := os.MkdirAll(filepath.Dir(socketPath), 0o700); err != nil {
		return nil, err
	}
	token, err := GenerateToken()
	if err != nil {
		return nil, err
	}
	if err := clearStaleSocket(socketPath); err != nil {
		return nil, err
	}
	listener, err := listen(socketPath)
	if err != nil {
		return nil, err
	}
	if err := restrictSocket(socketPath); err != nil {
		listener.Close()
		return nil, err
	}
	// Write the token only after the socket is ours: a losing second core must
	// never invalidate the running core's token.
	if err := WriteTokenFile(tokenPath, token); err != nil {
		listener.Close()
		os.Remove(socketPath)
		return nil, err
	}
	return &Server{
		socketPath: socketPath,
		tokenPath:  tokenPath,
		token:      token,
		maxFrame:   maxFrame,
		version:    cfg.Version,
		hub:        hub,
		listener:   listener,
		done:       make(chan struct{}),
		conns:      make(map[net.Conn]struct{}),
	}, nil
}

// clearStaleSocket removes a leftover socket only when nothing is listening.
func clearStaleSocket(path string) error {
	if _, err := os.Stat(path); err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	conn, err := dial(path)
	if err == nil {
		conn.Close()
		return fmt.Errorf("transport: core is already listening on %s", path)
	}
	return os.Remove(path)
}

// Token returns the token written for this run.
func (s *Server) Token() string { return s.token }

// SocketPath returns the bound socket path.
func (s *Server) SocketPath() string { return s.socketPath }

// TokenPath returns the token file path.
func (s *Server) TokenPath() string { return s.tokenPath }

// Serve accepts connections until the context is cancelled or Close is called.
func (s *Server) Serve(ctx context.Context) error {
	stop := make(chan struct{})
	defer close(stop)
	go func() {
		select {
		case <-ctx.Done():
			s.listener.Close()
		case <-s.done:
		case <-stop:
		}
	}()
	for {
		conn, err := s.listener.Accept()
		if err != nil {
			select {
			case <-s.done:
				return nil
			case <-ctx.Done():
				return nil
			default:
				return err
			}
		}
		s.track(conn)
		go s.handle(ctx, conn)
	}
}

// Close stops the listener and disconnects every client.
func (s *Server) Close() error {
	s.closeOnce.Do(func() {
		close(s.done)
		s.listener.Close()
		s.mu.Lock()
		for conn := range s.conns {
			conn.Close()
		}
		s.mu.Unlock()
		os.Remove(s.socketPath)
	})
	return nil
}

func (s *Server) track(conn net.Conn) {
	s.mu.Lock()
	s.conns[conn] = struct{}{}
	s.mu.Unlock()
}

func (s *Server) untrack(conn net.Conn) {
	s.mu.Lock()
	delete(s.conns, conn)
	s.mu.Unlock()
}
