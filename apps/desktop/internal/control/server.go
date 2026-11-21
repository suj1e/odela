package control

import (
	"context"
	"crypto/subtle"
	"errors"
	"net"
	"os"
	"sync"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// ErrAlreadyRunning means another control server already owns the socket.
var ErrAlreadyRunning = errors.New("control: another server is already listening on the control socket")

// ServerConfig configures a Server. Paths are required; Dispatcher is
// required and should never implement UI behaviour inside this package.
type ServerConfig struct {
	Paths      Paths
	Dispatcher Dispatcher
}

// Server is the desktop's local control endpoint. It owns the socket and the
// token file for one process lifetime.
type Server struct {
	cfg      ServerConfig
	ctx      context.Context
	cancel   context.CancelFunc
	listener net.Listener
	token    string

	mu       sync.Mutex
	conns    map[net.Conn]struct{}
	closed   bool
	connWG   sync.WaitGroup
	closeOne sync.Once
}

// NewServer validates config and prepares a server. Call Start before Serve.
func NewServer(cfg ServerConfig) (*Server, error) {
	if cfg.Paths.Socket == "" || cfg.Paths.Token == "" {
		return nil, errors.New("control: socket and token paths are required")
	}
	if cfg.Dispatcher == nil {
		return nil, errors.New("control: dispatcher is required")
	}
	ctx, cancel := context.WithCancel(context.Background())
	return &Server{
		cfg:    cfg,
		ctx:    ctx,
		cancel: cancel,
		conns:  make(map[net.Conn]struct{}),
	}, nil
}

// Start binds the socket, restricts it to the current user and writes a fresh
// 0600 token. A stale socket is removed; a live one yields ErrAlreadyRunning.
func (s *Server) Start() error {
	if err := ensureDir(s.cfg.Paths.Dir()); err != nil {
		return err
	}

	if _, err := os.Stat(s.cfg.Paths.Socket); err == nil {
		probeCtx, cancel := context.WithTimeout(s.ctx, 200*time.Millisecond)
		conn, dialErr := dialControl(probeCtx, s.cfg.Paths.Socket)
		cancel()
		if dialErr == nil {
			_ = conn.Close()
			return ErrAlreadyRunning
		}
		if err := os.Remove(s.cfg.Paths.Socket); err != nil && !os.IsNotExist(err) {
			return err
		}
	}

	listener, err := listenControl(s.cfg.Paths.Socket)
	if err != nil {
		return err
	}
	if err := chmodControlSocket(s.cfg.Paths.Socket); err != nil {
		_ = listener.Close()
		_ = os.Remove(s.cfg.Paths.Socket)
		return err
	}

	token, err := newToken()
	if err != nil {
		_ = listener.Close()
		_ = os.Remove(s.cfg.Paths.Socket)
		return err
	}
	if err := writeTokenFile(s.cfg.Paths.Token, token); err != nil {
		_ = listener.Close()
		_ = os.Remove(s.cfg.Paths.Socket)
		return err
	}

	s.listener = listener
	s.token = token
	return nil
}

// Serve accepts connections until Close. Each connection authenticates with
// the token and then exchanges ControlRequest/ControlResponse frames.
func (s *Server) Serve() error {
	if s.listener == nil {
		return errors.New("control: server not started")
	}
	for {
		conn, err := s.listener.Accept()
		if err != nil {
			if s.isClosed() || errors.Is(err, net.ErrClosed) {
				return nil
			}
			var netErr net.Error
			if errors.As(err, &netErr) && netErr.Timeout() {
				continue
			}
			return err
		}
		if !s.track(conn) {
			_ = conn.Close()
			return nil
		}
		s.connWG.Add(1)
		go func() {
			defer s.connWG.Done()
			defer s.untrack(conn)
			defer conn.Close()
			s.handle(conn)
		}()
	}
}

// Close stops accepting, cancels in-flight dispatches, closes connections and
// removes the socket and token. It is safe to call more than once.
func (s *Server) Close() error {
	var err error
	s.closeOne.Do(func() {
		s.mu.Lock()
		s.closed = true
		conns := make([]net.Conn, 0, len(s.conns))
		for conn := range s.conns {
			conns = append(conns, conn)
		}
		s.mu.Unlock()

		s.cancel()
		if s.listener != nil {
			err = s.listener.Close()
			if errors.Is(err, net.ErrClosed) {
				err = nil
			}
		}
		for _, conn := range conns {
			_ = conn.Close()
		}
		s.connWG.Wait()
		_ = os.Remove(s.cfg.Paths.Socket)
		_ = os.Remove(s.cfg.Paths.Token)
	})
	return err
}

// SocketPath reports the socket the server owns.
func (s *Server) SocketPath() string { return s.cfg.Paths.Socket }

func (s *Server) isClosed() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.closed
}

func (s *Server) track(conn net.Conn) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return false
	}
	s.conns[conn] = struct{}{}
	return true
}

func (s *Server) untrack(conn net.Conn) {
	s.mu.Lock()
	delete(s.conns, conn)
	s.mu.Unlock()
}

func (s *Server) handle(conn net.Conn) {
	frames := newFrameConn(conn)

	_ = conn.SetReadDeadline(time.Now().Add(5 * time.Second))
	var auth authRequest
	if err := frames.receive(&auth); err != nil {
		var decodeErr *frameDecodeError
		if errors.As(err, &decodeErr) {
			s.writeAuthFailure(frames, NewError(protocol.ControlErrorInvalidArgument, "%s", decodeErr))
		}
		return
	}
	_ = conn.SetReadDeadline(time.Time{})

	if auth.ProtocolVersion != protocol.ControlV1 {
		s.writeAuthFailure(frames, NewError(protocol.ControlErrorInvalidArgument, "unsupported protocol version %q", auth.ProtocolVersion))
		return
	}
	if subtle.ConstantTimeCompare([]byte(auth.Token), []byte(s.token)) != 1 {
		s.writeAuthFailure(frames, NewError(protocol.ControlErrorPermissionDenied, "invalid control token"))
		return
	}
	if err := frames.send(authResponse{ProtocolVersion: protocol.ControlV1, Ok: true}); err != nil {
		return
	}

	for {
		var req protocol.ControlRequest
		if err := frames.receive(&req); err != nil {
			var decodeErr *frameDecodeError
			if errors.As(err, &decodeErr) {
				response := protocol.ControlResponse{
					Id:              "invalid",
					ProtocolVersion: protocol.ControlV1,
					Ok:              false,
					Error:           NewError(protocol.ControlErrorInvalidArgument, "%s", decodeErr).wire(),
				}
				_ = frames.send(response)
			}
			return
		}
		response := protocol.ControlResponse{
			Id:              req.Id,
			ProtocolVersion: protocol.ControlV1,
			Ok:              true,
		}
		if verr := ValidateCommand(req); verr != nil {
			response.Ok = false
			response.Error = verr.wire()
		} else {
			result, err := s.dispatch(req)
			if err != nil {
				var controlErr *Error
				if !errors.As(err, &controlErr) {
					controlErr = NewError(protocol.ControlErrorInternal, "%v", err)
				}
				response.Ok = false
				response.Error = controlErr.wire()
			} else {
				if result == nil {
					result = map[string]any{}
				}
				response.Data = &result
			}
		}
		if err := frames.send(response); err != nil {
			return
		}
	}
}

func (s *Server) dispatch(req protocol.ControlRequest) (map[string]any, error) {
	args := req.Args
	if args == nil {
		args = map[string]any{}
	}
	return s.cfg.Dispatcher.Dispatch(s.ctx, req.Command, args)
}

func (s *Server) writeAuthFailure(frames *frameConn, err *Error) {
	_ = frames.send(authResponse{
		ProtocolVersion: protocol.ControlV1,
		Ok:              false,
		Error:           err.wire(),
	})
}
