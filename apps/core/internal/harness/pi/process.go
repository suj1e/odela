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
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness/ndjson"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

const (
	// Pi does not publish a frame cap; image prompts and agent_end can exceed
	// the generic 1 MiB JSONL limit. Keep a bounded but practical ceiling.
	defaultMaxFrame = 64 << 20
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

	mu              sync.Mutex
	state           *protocol.SessionState
	stateSeq        int
	nativeFile      string
	nativeID        string
	sessionName     string
	pendingCmds     map[string]pendingCommand
	turnID          string
	requestID       string
	pendingPromptID string
	turnActive      bool
	turnSettled     bool
	aborting        bool
	turnCount       int
	assistantID     string
	lastStop        string
	lastError       string
	messageIDs      map[string]int
	transcript      []protocol.Message
	toolIDs         map[string]protocol.Tool
	pending         map[string]protocol.UiRequest
	pendingTimers   map[string]*time.Timer
	queryPending    map[string]chan queryResult
	querySeq        int
	// subagentStates dedupes async widget rows so repeated setWidget frames do
	// not emit identical subagent.updated events.
	subagentStates map[string]string
	// modelPickerPending correlates one get_available_models round trip per
	// request id; modelPickerSeq makes those ids unique per process.
	modelPickerPending map[string]*modelPickerWait
	modelPickerSeq     int
	// treePending correlates one session tree read per request id;
	// treeSeq makes those ids unique per process.
	treePending map[string]chan treeResult
	treeSeq     int
	// compactPending correlates one manual compaction per request id;
	// compactSeq makes those ids unique per process.
	compactPending map[string]chan error
	compactSeq     int
	// actionPending correlates one-shot RPC helpers such as new_session and
	// get_available_thinking_levels; actionSeq keeps their ids unique.
	actionPending map[string]chan actionResult
	actionSeq     int
	// bashPending correlates shell runs by request id so concurrent bash
	// commands never mix their output; bashSeq keeps ids unique.
	bashPending map[string]*bashCall
	bashSeq     int
	// abortBashPending correlates abort_bash responses.
	abortBashPending map[string]chan error
	abortBashSeq     int
	// retryAbortRequested suppresses the "Retry cancelled" failure Pi emits
	// after an explicit abort_retry. retryActive scopes that suppression to the
	// retry generation the request belongs to.
	retryAbortRequested bool
	retryActive         bool
}

func newProcess(sessionID string, in io.ReadCloser, out io.WriteCloser, cmd *exec.Cmd) *Process {
	return &Process{
		sessionID:        sessionID,
		runID:            newRunID(),
		in:               in,
		out:              out,
		reader:           ndjson.NewReader(in, defaultMaxFrame),
		writer:           ndjson.NewWriter(out, defaultMaxFrame),
		cmd:              cmd,
		now:              time.Now,
		events:           make(chan protocol.Event, eventBuffer),
		done:             make(chan struct{}),
		runDone:          make(chan struct{}),
		messageIDs:       make(map[string]int),
		toolIDs:          make(map[string]protocol.Tool),
		pending:          make(map[string]protocol.UiRequest),
		pendingTimers:    make(map[string]*time.Timer),
		subagentStates:   make(map[string]string),
		pendingCmds:      make(map[string]pendingCommand),
		actionPending:    make(map[string]chan actionResult),
		bashPending:      make(map[string]*bashCall),
		abortBashPending: make(map[string]chan error),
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
	p.mu.Lock()
	defer p.mu.Unlock()
	p.state = data.toWorkspace(p.state)
	if data.SessionFile != "" {
		p.nativeFile = data.SessionFile
	}
	if data.SessionId != "" {
		p.nativeID = data.SessionId
	}
	p.sessionName = data.SessionName
}

// toWorkspace maps get_state onto the workspace state. Context usage survives a
// get_state refresh because only get_session_stats reports it.
func (d getStateData) toWorkspace(previous *protocol.SessionState) *protocol.SessionState {
	state := &protocol.SessionState{}
	if d.Model != nil && d.Model.Id != "" {
		model := d.Model.Id
		if d.Model.Provider != "" && !strings.Contains(model, "/") {
			model = d.Model.Provider + "/" + model
		}
		state.Model = &model
	}
	if d.ThinkingLevel != "" {
		level := d.ThinkingLevel
		state.ThinkingLevel = &level
	}
	state.IsCompacting = boolPointer(d.IsCompacting)
	state.AutoCompactionEnabled = boolPointer(d.AutoCompactionEnabled)
	if d.SteeringMode != "" {
		mode := d.SteeringMode
		state.SteeringMode = &mode
	}
	if d.FollowUpMode != "" {
		mode := d.FollowUpMode
		state.FollowUpMode = &mode
	}
	if usage := d.ContextUsage.toWorkspace(); usage != nil {
		state.ContextUsage = usage
	} else if previous != nil && previous.ContextUsage != nil {
		usage := *previous.ContextUsage
		state.ContextUsage = &usage
	}
	return state
}

func (d *contextUsageData) toWorkspace() *struct {
	ContextWindow int     `json:"contextWindow"`
	Percent       float32 `json:"percent"`
	Tokens        int     `json:"tokens"`
} {
	if d == nil || d.Tokens == nil || d.ContextWindow == nil {
		return nil
	}
	percent := float32(0)
	if d.Percent != nil {
		percent = *d.Percent
	}
	return &struct {
		ContextWindow int     `json:"contextWindow"`
		Percent       float32 `json:"percent"`
		Tokens        int     `json:"tokens"`
	}{ContextWindow: *d.ContextWindow, Percent: percent, Tokens: *d.Tokens}
}

// State returns a copy of the latest live state so callers cannot mutate the
// process snapshot.
func (p *Process) State() *protocol.SessionState {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.state == nil {
		return nil
	}
	state := *p.state
	if p.state.ContextUsage != nil {
		usage := *p.state.ContextUsage
		state.ContextUsage = &usage
	}
	return &state
}

// NativeSessionFile reports Pi's session file. A session id is not a file:
// callers persist and read this value as a path, so never substitute the id.
func (p *Process) NativeSessionFile() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.nativeFile
}

// SessionName reports Pi's own session name from get_state.
func (p *Process) SessionName() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.sessionName
}

// refreshState asks Pi for state that changes outside command responses. The
// replies update State(); snapshots read it on the next pull.
func (p *Process) refreshState() {
	p.mu.Lock()
	p.stateSeq++
	id := fmt.Sprintf("%s-state-%d", p.runID, p.stateSeq)
	p.mu.Unlock()
	if err := p.write(outGetState{Type: "get_state", Id: id}); err != nil {
		return
	}
	_ = p.write(outGetSessionStats{Type: "get_session_stats", Id: id + "-stats"})
}

// start launches the frame loop after a successful handshake.
func (p *Process) start() {
	if p.started.Swap(true) {
		return
	}
	// get_state runs in the handshake. Context usage and the slash catalog are
	// only available from separate requests, so ask once the loop is primed.
	if p.write(outGetSessionStats{Type: "get_session_stats", Id: p.runID + "-stats"}) == nil {
		_ = p.write(outGetCommands{Type: "get_commands", Id: p.runID + "-commands"})
	}
	go p.run()
}

func (p *Process) run() {
	defer close(p.runDone)
	defer p.closeEvents()
	// Release shell callers even when the child exits without Close, since the
	// frame loop is the only reader that could deliver their responses.
	defer p.failPendingShell()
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

// stopUITimerLocked cancels one pending request timer. Caller holds p.mu.
func (p *Process) stopUITimerLocked(id string) {
	if timer := p.pendingTimers[id]; timer != nil {
		timer.Stop()
		delete(p.pendingTimers, id)
	}
}

// stopUIPendingLocked cancels every pending request and timer. Caller holds p.mu.
func (p *Process) stopUIPendingLocked() {
	for id := range p.pendingTimers {
		p.stopUITimerLocked(id)
	}
	p.pending = make(map[string]protocol.UiRequest)
}

// Close stops the process. It is safe to call more than once.
func (p *Process) Close(ctx context.Context) error {
	p.closeOnce.Do(func() {
		p.closed.Store(true)
		p.mu.Lock()
		p.stopUIPendingLocked()
		p.mu.Unlock()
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

func boolPointer(value bool) *bool { return &value }
