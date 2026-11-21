package control

import (
	"context"
	"errors"
	"os"
	"runtime"
	"strings"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// ClientConfig configures a control client. Paths are required in tests and
// default to DefaultPaths in the CLI.
type ClientConfig struct {
	Paths Paths
	// Token overrides the token file. It exists for tests and for transports
	// that hold the token in memory; production reads Paths.Token.
	Token string
	// DialTimeout bounds connect and authentication. Defaults to 2s.
	DialTimeout time.Duration
	// RequestTimeout bounds one request when the context has no deadline.
	// Defaults to 30s.
	RequestTimeout time.Duration
}

// Client talks to one desktop control server.
type Client struct {
	cfg ClientConfig
}

// NewClient returns a client. Paths left empty fall back to DefaultPaths on
// first use.
func NewClient(cfg ClientConfig) *Client { return &Client{cfg: cfg} }

// Do sends one command and returns its data object. Errors carry a stable
// contract code; see ExitCode.
func (c *Client) Do(ctx context.Context, command protocol.ControlCommandName, args map[string]any) (map[string]any, error) {
	if _, ok := LookupCommand(command); !ok {
		return nil, NewError(protocol.ControlErrorInvalidArgument, "unknown command %q", command)
	}
	if args == nil {
		args = map[string]any{}
	}
	id := newRequestID()
	req := protocol.ControlRequest{
		Id:              id,
		ProtocolVersion: protocol.ControlV1,
		Command:         command,
		Args:            args,
	}
	if err := ValidateCommand(req); err != nil {
		return nil, err
	}

	frames, err := c.open(ctx)
	if err != nil {
		return nil, err
	}
	defer frames.conn.Close()

	reqTimeout := c.cfg.RequestTimeout
	if reqTimeout <= 0 {
		reqTimeout = 30 * time.Second
	}
	if _, ok := ctx.Deadline(); !ok {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, reqTimeout)
		defer cancel()
	}
	if deadline, ok := ctx.Deadline(); ok {
		_ = frames.conn.SetDeadline(deadline)
	}

	if err := frames.send(req); err != nil {
		return nil, NewError(protocol.ControlErrorNotRunning, "control connection closed: %v", err)
	}
	var response protocol.ControlResponse
	if err := frames.receive(&response); err != nil {
		if ctx.Err() != nil {
			return nil, NewError(protocol.ControlErrorTimeout, "control request timed out")
		}
		var decodeErr *frameDecodeError
		if errors.As(err, &decodeErr) {
			return nil, NewError(protocol.ControlErrorInternal, "invalid response frame: %s", decodeErr)
		}
		return nil, NewError(protocol.ControlErrorNotRunning, "control connection closed: %v", err)
	}
	if response.Id != id {
		return nil, NewError(protocol.ControlErrorInternal, "response id %q does not match request id %q", response.Id, id)
	}
	if response.ProtocolVersion != protocol.ControlV1 {
		return nil, NewError(protocol.ControlErrorUnsupported, "unsupported response protocol version %q", response.ProtocolVersion)
	}
	if !response.Ok {
		if response.Error == nil {
			return nil, NewError(protocol.ControlErrorInternal, "control response failed without an error")
		}
		return nil, &Error{Code: response.Error.Code, Message: response.Error.Message}
	}
	if response.Data == nil {
		return map[string]any{}, nil
	}
	return *response.Data, nil
}

// Ping authenticates against the server without dispatching a command. It is
// how `--skills` and `status` learn whether the app is running.
func (c *Client) Ping(ctx context.Context) error {
	frames, err := c.open(ctx)
	if err != nil {
		return err
	}
	return frames.conn.Close()
}

// Running reports whether a control server answers on paths. It never blocks
// longer than ctx.
func Running(ctx context.Context, paths Paths) bool {
	return NewClient(ClientConfig{Paths: paths, DialTimeout: 300 * time.Millisecond}).Ping(ctx) == nil
}

func (c *Client) open(ctx context.Context) (*frameConn, error) {
	paths := c.cfg.Paths
	if paths.Socket == "" || paths.Token == "" {
		defaults, err := DefaultPaths()
		if err != nil {
			return nil, NewError(protocol.ControlErrorInternal, "resolve control paths: %v", err)
		}
		paths = defaults
	}

	token := c.cfg.Token
	if token == "" {
		var err error
		token, err = readToken(paths.Token)
		if err != nil {
			return nil, err
		}
	}

	dialTimeout := c.cfg.DialTimeout
	if dialTimeout <= 0 {
		dialTimeout = 2 * time.Second
	}
	dialCtx := ctx
	if _, ok := ctx.Deadline(); !ok {
		var cancel context.CancelFunc
		dialCtx, cancel = context.WithTimeout(ctx, dialTimeout)
		defer cancel()
	}

	conn, err := dialControl(dialCtx, paths.Socket)
	if err != nil {
		if ctx.Err() != nil {
			return nil, NewError(protocol.ControlErrorTimeout, "connecting to the app timed out")
		}
		return nil, NewError(protocol.ControlErrorNotRunning, "app is not running: %v", err)
	}
	frames := newFrameConn(conn)

	authTimeout := dialTimeout
	if deadline, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(deadline)
	} else {
		_ = conn.SetDeadline(time.Now().Add(authTimeout))
	}
	if err := frames.send(authRequest{ProtocolVersion: protocol.ControlV1, Token: token}); err != nil {
		_ = conn.Close()
		return nil, NewError(protocol.ControlErrorNotRunning, "app is not running: %v", err)
	}
	var ack authResponse
	if err := frames.receive(&ack); err != nil {
		_ = conn.Close()
		if ctx.Err() != nil {
			return nil, NewError(protocol.ControlErrorTimeout, "control authentication timed out")
		}
		return nil, NewError(protocol.ControlErrorPermissionDenied, "control authentication failed: %v", err)
	}
	if !ack.Ok || ack.Error != nil {
		_ = conn.Close()
		if ack.Error == nil {
			return nil, NewError(protocol.ControlErrorPermissionDenied, "control authentication rejected")
		}
		return nil, &Error{Code: ack.Error.Code, Message: ack.Error.Message}
	}
	_ = conn.SetDeadline(time.Time{})
	return frames, nil
}

// readToken reads the 0600 control token. On Unix it refuses a file readable
// by other users, as ADR-0005 requires.
func readToken(path string) (string, error) {
	info, err := os.Stat(path)
	if err != nil {
		if os.IsNotExist(err) {
			return "", NewError(protocol.ControlErrorNotRunning, "app is not running: control token is missing")
		}
		return "", NewError(protocol.ControlErrorNotRunning, "read control token: %v", err)
	}
	if runtime.GOOS != "windows" && info.Mode().Perm()&0o077 != 0 {
		return "", NewError(protocol.ControlErrorPermissionDenied, "control token %s has mode %04o, want 0600", path, info.Mode().Perm())
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return "", NewError(protocol.ControlErrorNotRunning, "read control token: %v", err)
	}
	token := strings.TrimSpace(string(data))
	if token == "" {
		return "", NewError(protocol.ControlErrorPermissionDenied, "control token is empty")
	}
	return token, nil
}
