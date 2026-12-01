package omp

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

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/harness/ndjson"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

const (
	defaultMaxFrame  = ndjson.DefaultMaxFrameSize
	eventBuffer      = 256
	handshakeTimeout = 10 * time.Second
)

// ErrUnsupportedCommand is returned for commands OMP cannot encode.
var ErrUnsupportedCommand = errors.New("omp: unsupported command")

// Process is a running OMP process with normalized workspace output.
type Process struct {
	sessionID string
	runID     string

	in     io.ReadCloser
	out    io.WriteCloser
	reader *ndjson.Reader
	frames *frameReader
	writer *ndjson.Writer
	cmd    *exec.Cmd

	events  chan protocol.Event
	done    chan struct{}
	runDone chan struct{}
	started atomic.Bool
	closed  atomic.Bool

	closeOnce sync.Once

	emitMu       sync.Mutex
	eventsClosed bool

	mu                 sync.Mutex
	messageIDs         map[string]string
	toolIDs            map[string]string
	tools              map[string]protocol.Tool
	pending            map[string]protocol.UiRequest
	localCompleted     map[string]struct{}
	turnID             string
	promptID           string
	turnCount          int
	turnStarted        bool
	turnSettled        bool
	lastTurnStopReason string
	lastTurnError      string
	aborting           bool
	settleEmitted      bool
	lastStatus         string
	lastResultID       string
	state              *protocol.SessionState
	modelProvider      string
	configuredThinking string
	// retryActive and retryAbortRequested let auto_retry_end distinguish an
	// exhausted retry from one the user cancelled with abort_retry.
	retryActive         bool
	retryAbortRequested bool
	// modelRefreshPending marks that model_changed asked for a get_state
	// snapshot; the next response emits session.updated only on a real diff.
	modelRefreshPending bool
	predictPending      map[string]chan string
	modelPickerPending  map[string]chan modelPickerResult
	subagentPending     map[string]chan subagentMessagesResult
	// subagentControlPending correlates cancel_subagent/steer_subagent
	// responses; subagentsPending correlates get_subagents snapshots.
	subagentControlPending map[string]chan error
	subagentsPending       map[string]chan subagentsResult
	bashPending            map[string]chan bashCommandResult
	abortBashPending       map[string]chan error
	btwPending             map[string]string
	goalPending            map[string]string
	compactPending         map[string]chan error
	authPending            map[string]chan authResult
	treePending            map[string]chan treeResult
	queryPending           map[string]chan queryResult
	querySeq               int
	contextQueryID         string
	contextQueryText       string
	cwd                    string
	hostTools              []harness.HostToolDefinition
	hostURISchemes         []harness.HostURIScheme
	treeSeq                int
	nativeFile             string
}

func newProcess(sessionID string, in io.ReadCloser, out io.WriteCloser, cmd *exec.Cmd) *Process {
	reader := ndjson.NewReader(in, defaultMaxFrame)
	return &Process{
		sessionID:              sessionID,
		runID:                  newRunID(),
		in:                     in,
		out:                    out,
		reader:                 reader,
		frames:                 newFrameReader(reader),
		writer:                 ndjson.NewWriter(out, defaultMaxFrame),
		cmd:                    cmd,
		events:                 make(chan protocol.Event, eventBuffer),
		done:                   make(chan struct{}),
		runDone:                make(chan struct{}),
		messageIDs:             make(map[string]string),
		toolIDs:                make(map[string]string),
		tools:                  make(map[string]protocol.Tool),
		pending:                make(map[string]protocol.UiRequest),
		localCompleted:         make(map[string]struct{}),
		predictPending:         make(map[string]chan string),
		modelPickerPending:     make(map[string]chan modelPickerResult),
		subagentPending:        make(map[string]chan subagentMessagesResult),
		subagentControlPending: make(map[string]chan error),
		subagentsPending:       make(map[string]chan subagentsResult),
		bashPending:            make(map[string]chan bashCommandResult),
		abortBashPending:       make(map[string]chan error),
		btwPending:             make(map[string]string),
		goalPending:            make(map[string]string),
		compactPending:         make(map[string]chan error),
		authPending:            make(map[string]chan authResult),
		treePending:            make(map[string]chan treeResult),
	}
}

func newRunID() string {
	var raw [6]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return strconv.FormatInt(time.Now().UnixNano(), 36)
	}
	return hex.EncodeToString(raw[:])
}

// handshake reads ready, negotiates v2 when OMP offers it, and sends the
// bootstrap commands. OMP's ready and command frames are always v1 JSONL; v2
// only changes how oversized stdout frames are transported. A v1-only OMP
// keeps working; a failed v2 negotiation is ignored.
func (p *Process) handshake(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, handshakeTimeout)
	defer cancel()

	raw, err := p.reader.ReadFrame(ctx)
	if err != nil {
		return err
	}
	var ready wireFrame
	if err := json.Unmarshal(raw, &ready); err != nil {
		return fmt.Errorf("decode ready: %w", err)
	}
	if ready.Type != "ready" {
		return fmt.Errorf("first OMP frame is %q, want ready", ready.Type)
	}
	if ready.ProtocolVersion != 1 {
		return fmt.Errorf("unsupported protocolVersion %d (supported %v)", ready.ProtocolVersion, ready.SupportedProtocolVersions)
	}
	if ready.MaxFrameBytes > 0 {
		p.writer = ndjson.NewWriter(p.out, ready.MaxFrameBytes)
	}
	if ready.MaxReassembledFrameBytes > 0 {
		p.frames.SetMax(ready.MaxReassembledFrameBytes)
	}
	if supportsProtocol(ready.SupportedProtocolVersions, 2) {
		if err := p.write(outNegotiateProtocol{
			Type:            "negotiate_protocol",
			Id:              p.runID + "-protocol",
			ProtocolVersion: 2,
		}); err != nil {
			return err
		}
	}
	if err := p.write(outGetState{Type: "get_state", Id: p.runID + "-state"}); err != nil {
		return err
	}
	if err := p.registerHostTools(ctx); err != nil {
		return err
	}
	if err := p.registerHostURISchemes(ctx); err != nil {
		return err
	}
	if err := p.write(outSetAskDialog{Type: "set_ask_dialog", Id: p.runID + "-ask", Enabled: true}); err != nil {
		return err
	}
	if err := p.write(outSetSubagentSubscription{Type: "set_subagent_subscription", Id: p.runID + "-subagents", Level: "events"}); err != nil {
		return err
	}
	return p.write(outGetAvailableCommands{Type: "get_available_commands", Id: p.runID + "-commands"})
}

func supportsProtocol(versions []int, want int) bool {
	for _, version := range versions {
		if version == want {
			return true
		}
	}
	return false
}

// start launches the frame loop. Spawn calls it after a successful handshake;
// tests use it directly with in-memory pipes.
func (p *Process) start() {
	if p.started.Swap(true) {
		return
	}
	go p.run()
}

func (p *Process) run() {
	defer close(p.runDone)
	defer p.closeEvents()
	defer p.failPendingCompaction()
	defer p.failPendingSubagentControl()
	defer p.failPendingBash()
	for {
		raw, err := p.frames.ReadFrame(context.Background())
		if err != nil {
			fatalTransport := errors.Is(err, ErrChunkInvalid) || errors.Is(err, ErrChunkInterrupted)
			if !p.closed.Load() {
				switch {
				case fatalTransport:
					p.emitError(protocol.ErrorCodeInternal, "OMP RPC v2 stream failed: "+err.Error(), false)
				case errors.Is(err, ndjson.ErrFrameTooLarge):
					p.emitError(protocol.ErrorCodeInternal, "OMP frame exceeded the transport limit: "+err.Error(), false)
				default:
					p.emitError(protocol.ErrorCodeHarnessCrashed, "OMP process ended unexpectedly", true)
				}
			}
			if fatalTransport {
				go p.Close(context.Background())
			}
			return
		}
		var frame wireFrame
		if err := json.Unmarshal(raw, &frame); err != nil {
			// Keep the raw frame summary so a bad harness frame is attributable.
			p.emitError(protocol.ErrorCodeInternal, "failed to decode OMP frame: "+tail(string(raw), 200), false)
			continue
		}
		frame.raw = append(json.RawMessage(nil), raw...)
		p.handleFrame(&frame)
	}
}

// Events returns normalized workspace events.
func (p *Process) Events() <-chan protocol.Event { return p.events }

// State returns the latest get_state snapshot mapped to workspace SessionState.
func (p *Process) State() *protocol.SessionState {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.state
}

// NativeSessionFile reports the OMP session file from get_state, when known.
func (p *Process) NativeSessionFile() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.nativeFile
}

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
