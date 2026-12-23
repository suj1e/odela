package hc

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strconv"
	"sync"

	"github.com/suj1e/odela/apps/core/internal/hidewindow"
)

type rpcResult struct {
	result json.RawMessage
	error  *rpcError
	err    error
}

type requestConn struct {
	cmd       *exec.Cmd
	stdin     io.WriteCloser
	writeMu   sync.Mutex
	mu        sync.Mutex
	pending   map[uint64]chan rpcResult
	done      chan struct{}
	closeOnce sync.Once
	stderr    *tailBuffer
}

func (c *Client) startRequestConn() (*requestConn, error) {
	cmd := exec.Command(c.path(), "connect")
	cmd.Env = os.Environ()
	hidewindow.Apply(cmd)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		_ = stdin.Close()
		return nil, err
	}
	stderrPipe, err := cmd.StderrPipe()
	if err != nil {
		_ = stdin.Close()
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		_ = stdin.Close()
		return nil, err
	}
	conn := &requestConn{
		cmd:     cmd,
		stdin:   stdin,
		pending: make(map[uint64]chan rpcResult),
		done:    make(chan struct{}),
		stderr:  newTailBuffer(4096),
	}
	go func() { _, _ = io.Copy(conn.stderr, stderrPipe) }()
	go conn.readLoop(stdout)
	go func() {
		waitErr := cmd.Wait()
		msg := fmt.Sprintf("hc connect exited: %v", waitErr)
		if tail := conn.stderr.String(); tail != "" {
			msg += ": " + tail
		}
		conn.failPending(errors.New(msg))
		close(conn.done)
	}()
	return conn, nil
}

func (rc *requestConn) readLoop(stdout io.ReadCloser) {
	reader := bufio.NewReader(stdout)
	for {
		line, err := reader.ReadBytes('\n')
		trimmed := bytes.TrimSpace(line)
		if len(trimmed) > 0 {
			rc.dispatchLine(trimmed)
		}
		if err != nil {
			rc.close()
			return
		}
	}
}

func (rc *requestConn) dispatchLine(line []byte) {
	var env struct {
		JSONRPC string          `json:"jsonrpc"`
		ID      json.RawMessage `json:"id"`
		Method  string          `json:"method"`
		Result  json.RawMessage `json:"result"`
		Error   *rpcError       `json:"error"`
	}
	if err := json.Unmarshal(line, &env); err != nil {
		return
	}
	if env.Method != "" || len(env.ID) == 0 {
		return
	}
	id, err := strconv.ParseUint(string(bytes.TrimSpace(env.ID)), 10, 64)
	if err != nil {
		return
	}
	rc.mu.Lock()
	ch, ok := rc.pending[id]
	if ok {
		delete(rc.pending, id)
	}
	rc.mu.Unlock()
	if ok {
		ch <- rpcResult{result: env.Result, error: env.Error}
	}
}

func (rc *requestConn) register(id uint64, ch chan rpcResult) {
	rc.mu.Lock()
	rc.pending[id] = ch
	rc.mu.Unlock()
}

func (rc *requestConn) removePending(id uint64) {
	rc.mu.Lock()
	delete(rc.pending, id)
	rc.mu.Unlock()
}

func (rc *requestConn) failPending(err error) {
	rc.mu.Lock()
	pending := rc.pending
	rc.pending = make(map[uint64]chan rpcResult)
	rc.mu.Unlock()
	for _, ch := range pending {
		ch <- rpcResult{err: err}
	}
}

func (rc *requestConn) writeRequest(payload []byte) error {
	rc.writeMu.Lock()
	defer rc.writeMu.Unlock()
	buf := append(payload, '\n')
	for len(buf) > 0 {
		n, err := rc.stdin.Write(buf)
		if err != nil {
			return err
		}
		buf = buf[n:]
	}
	return nil
}

func (rc *requestConn) close() {
	rc.closeOnce.Do(func() {
		_ = rc.stdin.Close()
		if rc.cmd.Process != nil {
			_ = rc.cmd.Process.Kill()
		}
	})
}

type tailBuffer struct {
	mu  sync.Mutex
	max int
	buf []byte
}

func newTailBuffer(max int) *tailBuffer {
	return &tailBuffer{max: max}
}

func (t *tailBuffer) Write(p []byte) (int, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.buf = append(t.buf, p...)
	if len(t.buf) > t.max {
		t.buf = append([]byte(nil), t.buf[len(t.buf)-t.max:]...)
	}
	return len(p), nil
}

func (t *tailBuffer) String() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	return string(t.buf)
}
