package pi

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os/exec"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness/ndjson"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

const (
	defaultMaxFrame = ndjson.DefaultMaxFrameSize
	eventBuffer     = 256
)

// ErrUnsupportedCommand is returned for workspace commands Pi cannot encode.
var ErrUnsupportedCommand = errors.New("pi: unsupported command")

// Process is a running Pi RPC process with normalized workspace output.
type Process struct {
	sessionID string
	runID     string

	in     io.ReadCloser
	out    io.WriteCloser
	reader *ndjson.Reader
	writer *ndjson.Writer
	cmd    *exec.Cmd
	now    func() time.Time

	events  chan protocol.Event
	done    chan struct{}
	runDone chan struct{}
	started atomic.Bool
	closed  atomic.Bool

	closeOnce sync.Once

	emitMu       sync.Mutex
	eventsClosed bool

	mu           sync.Mutex
	state        *protocol.SessionState
	turnID       string
	requestID    string
	turnActive   bool
	turnSettled  bool
	aborting     bool
	turnCount    int
	assistantID  string
	lastStop     string
	lastError    string
	messageIDs   map[string]int
	transcript   []protocol.Message
	toolIDs      map[string]protocol.Tool
	pending      map[string]protocol.UiRequest
	stateRequest string
}

func newProcess(sessionID string, in io.ReadCloser, out io.WriteCloser, cmd *exec.Cmd) *Process {
	return &Process{
		sessionID:  sessionID,
		runID:      newRunID(),
		in:         in,
		out:        out,
		reader:     ndjson.NewReader(in, defaultMaxFrame),
		writer:     ndjson.NewWriter(out, defaultMaxFrame),
		cmd:        cmd,
		now:        time.Now,
		events:     make(chan protocol.Event, eventBuffer),
		done:       make(chan struct{}),
		runDone:    make(chan struct{}),
		messageIDs: make(map[string]int),
		toolIDs:    make(map[string]protocol.Tool),
		pending:    make(map[string]protocol.UiRequest),
	}
}

func newRunID() string {
	var raw [6]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return strconv.FormatInt(time.Now().UnixNano(), 36)
	}
	return hex.EncodeToString(raw[:])
}

// handshake performs the Pi health check. Pi has no ready frame, so the first
// frame is the get_state response; its successful response is the only signal
// that the process is usable.
func (p *Process) handshake(ctx context.Context) error {
	requestID := p.runID + "-state"
	p.stateRequest = requestID
	if err := p.write(outGetState{Type: "get_state", Id: requestID}); err != nil {
		return err
	}
	for {
		raw, err := p.reader.ReadFrame(ctx)
		if err != nil {
			return err
		}
		var frame wireFrame
		if err := json.Unmarshal(raw, &frame); err != nil {
			return fmt.Errorf("decode frame: %w", err)
		}
		if frame.Type != "response" || frame.Id != requestID {
			// Pi emits nothing before a command; ignore stragglers rather than
			// failing the handshake on an unrelated frame.
			continue
		}
		if !frame.Success {
			return fmt.Errorf("get_state failed: %s", frameError(frame.Error))
		}
		p.applyState(frame.Data)
		return nil
	}
}

func (p *Process) applyState(raw json.RawMessage) {
	if len(raw) == 0 {
		return
	}
	var data getStateData
	if err := json.Unmarshal(raw, &data); err != nil {
		return
	}
	state := &protocol.SessionState{}
	if data.Model != nil && data.Model.Id != "" {
		state.Model = new(data.Model.Id)
	}
	if data.ThinkingLevel != "" {
		state.ThinkingLevel = new(data.ThinkingLevel)
	}
	p.mu.Lock()
	p.state = state
	p.mu.Unlock()
}

// start launches the frame loop after a successful handshake.
func (p *Process) start() {
	if p.started.Swap(true) {
		return
	}
	go p.run()
}

func (p *Process) run() {
	defer close(p.runDone)
	defer p.closeEvents()
	for {
		raw, err := p.reader.ReadFrame(context.Background())
		if err != nil {
			if !p.closed.Load() {
				turnID := p.currentTurnID()
				p.emitError(protocol.ErrorCodeHarnessCrashed, "Pi process ended unexpectedly", true, turnID)
			}
			return
		}
		var frame wireFrame
		if err := json.Unmarshal(raw, &frame); err != nil {
			p.emitError(protocol.ErrorCodeInternal, "failed to decode Pi frame", false, p.currentTurnID())
			continue
		}
		p.handleFrame(&frame)
	}
}

// Events returns normalized workspace events.
func (p *Process) Events() <-chan protocol.Event { return p.events }

// Close stops the process. It is safe to call more than once.
func (p *Process) Close(ctx context.Context) error {
	p.closeOnce.Do(func() {
		p.closed.Store(true)
		close(p.done)
		if p.out != nil {
			_ = p.out.Close()
		}
		if p.cmd != nil && p.cmd.Process != nil {
			_ = p.cmd.Process.Kill()
			_ = p.cmd.Wait()
		}
		if p.in != nil {
			_ = p.in.Close()
		}
	})
	if !p.started.Load() {
		return nil
	}
	select {
	case <-p.runDone:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (p *Process) write(value interface{}) error {
	payload, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return p.writer.WriteFrame(context.Background(), payload)
}

func (p *Process) emit(value interface{}) {
	payload, err := json.Marshal(value)
	if err != nil {
		return
	}
	var event protocol.Event
	if err := event.UnmarshalJSON(payload); err != nil {
		return
	}
	p.emitEvent(event)
}

func (p *Process) emitEvent(event protocol.Event) {
	p.emitMu.Lock()
	defer p.emitMu.Unlock()
	if p.eventsClosed {
		return
	}
	select {
	case p.events <- event:
	case <-p.done:
	}
}

func (p *Process) closeEvents() {
	p.emitMu.Lock()
	defer p.emitMu.Unlock()
	if !p.eventsClosed {
		p.eventsClosed = true
		close(p.events)
	}
}
