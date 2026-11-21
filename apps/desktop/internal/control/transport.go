package control

import (
	"bufio"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net"
	"os"
	"path/filepath"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// maxFrame bounds one JSON line. Screenshots are referenced by path, not
// embedded, so a megabyte is generous.
const maxFrame = 1 << 20

// authRequest is the transport-level handshake. The token never appears in a
// ControlRequest or in logs.
type authRequest struct {
	ProtocolVersion protocol.ControlProtocolVersion `json:"protocolVersion"`
	Token           string                          `json:"token"`
}

// authResponse acknowledges a handshake. On failure Error carries the stable
// contract code (permission_denied for a bad token).
type authResponse struct {
	ProtocolVersion protocol.ControlProtocolVersion `json:"protocolVersion"`
	Ok              bool                            `json:"ok"`
	Error           *protocol.ControlError          `json:"error,omitempty"`
}

func encodeFrame(w io.Writer, value any) error {
	data, err := json.Marshal(value)
	if err != nil {
		return err
	}
	data = append(data, '\n')
	_, err = w.Write(data)
	return err
}

func newRequestID() string {
	var buf [8]byte
	if _, err := rand.Read(buf[:]); err != nil {
		return "request"
	}
	return hex.EncodeToString(buf[:])
}

func newToken() (string, error) {
	var buf [32]byte
	if _, err := rand.Read(buf[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf[:]), nil
}

// writeTokenFile atomically writes the token with mode 0600.
func writeTokenFile(path, token string) error {
	dir := filepath.Dir(path)
	if err := ensureDir(dir); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".control.token-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)
	if err := tmp.Chmod(0o600); err != nil {
		_ = tmp.Close()
		return err
	}
	if _, err := tmp.WriteString(token + "\n"); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		_ = tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	// os.Rename replaces on Unix; Windows needs the destination gone first.
	_ = os.Remove(path)
	return os.Rename(tmpName, path)
}

// frameConn turns a stream connection into one JSON object per line.
type frameConn struct {
	conn   net.Conn
	reader *bufio.Scanner
	writer *bufio.Writer
}

func newFrameConn(conn net.Conn) *frameConn {
	scanner := bufio.NewScanner(conn)
	scanner.Buffer(make([]byte, 4096), maxFrame)
	return &frameConn{
		conn:   conn,
		reader: scanner,
		writer: bufio.NewWriter(conn),
	}
}

func (f *frameConn) send(value any) error {
	if err := encodeFrame(f.writer, value); err != nil {
		return err
	}
	return f.writer.Flush()
}

// frameDecodeError marks a syntactically invalid JSON line so the server can
// answer with the contract's ControlBadRequest instead of closing silently.
type frameDecodeError struct{ err error }

func (e *frameDecodeError) Error() string { return "invalid frame: " + e.err.Error() }

func (f *frameConn) receive(value any) error {
	if !f.reader.Scan() {
		if err := f.reader.Err(); err != nil {
			return err
		}
		return errors.New("control: connection closed")
	}
	if err := json.Unmarshal(f.reader.Bytes(), value); err != nil {
		return &frameDecodeError{err: err}
	}
	return nil
}
