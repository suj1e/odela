// Package chat is the Wave 0 chat pane. One consumer goroutine started with
// the pane drains the core client's event stream, so streaming updates do not
// depend on a repaint; each event asks the app for a frame. Tools and UI
// requests are shown too, and composing is wired to the client.
package chat

import (
	"sync"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/editor"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/settings"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// Pane is the built-in chat surface.
type Pane struct {
	mu sync.Mutex

	client    client.CoreClient
	id        string
	title     string
	sessionID string

	prompt          string
	history         []string
	historyIndex    int
	historyDraft    string
	lastEscape      time.Time
	prediction      string
	predictionText  string
	predictSeq      uint64
	composerState   *editor.State
	composerText    string
	composerVersion uint64
	composerGhost   string
	composerAt      int
	composerTheme   *editor.Theme
	composerBase    *ui.Theme
	composerMeasure float32
	workingEffect   string
	reducedMotion   bool
	workingAt       time.Time
	entries         []entry
	streamText      int
	streamThinking  int
	turnActive      bool
	lastSeq         int

	meta            Meta
	invalidate      func()
	alert           func(Alert)
	status          func(Status)
	onTitle         func(string)
	onSessionUpdate func(SessionUpdate)
	onApproval      func(string)
	onOpenFile      func(string)
	onOpenURL       func(string)
	onActivity      func()
	autoApprove     bool
	stop            chan struct{}
	done            chan struct{}
	stopOnce        sync.Once

	pending        []protocol.UiRequest
	uiDraft        map[string]*string
	uiSent         map[string]bool
	uiPicked       map[string]map[string]bool
	uiFormText     map[string]map[string]*string
	uiFormCheck    map[string]*bool
	uiFormError    map[string]string
	todos          []todoPhase
	todoOpen       bool
	subagents      map[string]protocol.Subagent
	images         []promptImage
	commands       []protocol.SlashCommand
	commandsLoaded bool
	capabilities   *protocol.HarnessCapabilities
	slashIndex     int
	slashDismissed bool
	slashScroll    bool
	slashList      ui.ListState
	toolImages     map[string][]*ui.Bitmap
	toolDiffs      map[string]*editor.DiffState
	diffOpen       map[string]*bool
	diffPath       map[string]string
	diffWrite      map[string]bool
	abortSent      bool
	nextCommand    int
	commandRequest string
	queueSteering  []string
	queueFollowUp  []string

	btwRecords     []protocol.BtwRecord
	btwLive        map[string]string
	btwSelected    string
	btwOpen        bool
	btwHistoryOpen bool
	btwAsking      bool
	btwErr         string
	btwHistoryErr  string

	permissionOpen   bool
	composerMoreOpen bool
	reasoningOpen    bool
	composerFlash    composerFlash
	composerFlashAt  time.Time
	onWorkspace      func()

	goal      *protocol.Goal
	goalState protocol.GoalState
	goalOpen  bool
	goalDraft string
	goalBusy  bool
	goalErr   string

	compactOpen  bool
	compactDraft string
	compactBusy  bool
	compactDone  bool
	compactErr   string

	treeOpen       bool
	treeEntries    []protocol.SessionEntry
	treeLeaf       string
	treeSelected   string
	treeList       ui.ListState
	treeLoading    bool
	treeLoaded     bool
	treeBusy       bool
	treeErr        string
	treeLabelEdit  string
	treeLabelDraft string
	treeSummarize  bool

	height             *float32
	localHeight        float32
	chooseFile         func() (string, error)
	clipboard          func() ([]byte, []string)
	modelOpen          bool
	modelDraft         string
	modelQuery         string
	modelList          ui.ListState
	modelRows          []client.ModelPickerRow
	modelRecent        int
	modelTotal         int
	modelThinking      []string
	modelLevel         string
	modelAuto          bool
	modelLoading       bool
	modelLoaded        bool
	modelUnsupported   bool
	modelErr           string
	modelShowAll       bool
	modelThinkingIndex float64
	scroll             ui.ScrollState
	scrollTo           int
	follow             bool
	scrollEnd          bool
	activeTick         int
	sparseTicks        bool
}

// Status is the live turn phase the sidebar groups sessions by.
type Status int

const (
	StatusWorking Status = iota
	StatusBlocked
	StatusError
	StatusDone
	StatusIdle
)

// AlertKind identifies the desktop alert a chat event should raise.
type AlertKind int

const (
	AlertTurnComplete AlertKind = iota
	AlertApprovalNeeded
	AlertBackgroundFailure
)

// Alert is one event the app may turn into a desktop notification. Chat owns
// event delivery, so it exposes intent rather than importing MyGo.
type Alert struct {
	Kind   AlertKind
	Detail string
}

// SetAlertHandler installs the callback used for turn and approval alerts.
func (p *Pane) SetAlertHandler(fn func(Alert)) {
	p.mu.Lock()
	p.alert = fn
	p.mu.Unlock()
}

// SessionUpdate is a harness-originated metadata change. Empty fields were not
// part of that update.
type SessionUpdate struct {
	Title    string
	Model    string
	Thinking string
}

// SetSessionUpdateHandler installs the callback for harness-originated title,
// model and thinking changes.
func (p *Pane) SetSessionUpdateHandler(fn func(SessionUpdate)) {
	p.mu.Lock()
	p.onSessionUpdate = fn
	p.mu.Unlock()
}

// SetStatusHandler installs the callback used for the live session state.
func (p *Pane) SetStatusHandler(fn func(Status)) {
	p.mu.Lock()
	p.status = fn
	p.mu.Unlock()
}

// SetTitleHandler installs the callback used for the first user prompt's
// provisional session title.
func (p *Pane) SetTitleHandler(fn func(string)) {
	p.mu.Lock()
	p.onTitle = fn
	p.mu.Unlock()
}

// SetAutoApprove answers approval requests affirmatively without showing the
// card. It is used as a safety net for an already yolo-configured session.
func (p *Pane) SetAutoApprove(on bool) {
	p.mu.Lock()
	p.autoApprove = on
	var pending []protocol.UiRequest
	if on {
		pending = append(pending, p.pending...)
	}
	p.mu.Unlock()
	if !on {
		return
	}
	for _, req := range pending {
		p.autoApproveRequest(req)
	}
}

func (p *Pane) autoApproveEnabled() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.autoApprove
}

func (p *Pane) notifyTitle(title string) {
	p.mu.Lock()
	fn := p.onTitle
	p.mu.Unlock()
	if fn != nil {
		fn(title)
	}
}

func (p *Pane) notifySessionUpdate(update SessionUpdate) {
	p.mu.Lock()
	fn := p.onSessionUpdate
	p.mu.Unlock()
	if fn != nil {
		fn(update)
	}
}

func (p *Pane) notifyStatus(status Status) {
	p.mu.Lock()
	fn := p.status
	p.mu.Unlock()
	if fn != nil {
		fn(status)
	}
}

// Meta is the environment line under the composer. It comes from the
// workspace and core's snapshot; empty fields fall back to neutral labels.
type Meta struct {
	Folder         string
	Branch         string
	Model          string
	Thinking       string
	Harness        string
	ApprovalMode   string
	ContextTokens  int
	ContextWindow  int
	ContextPercent float32
}

type entryKind int

const (
	entryUser entryKind = iota
	entryAssistant
	entryThinking
	entryTool
	entryError
	entryNotice
	entryResolved
	entryCommandOutput
)

// entry is one row of the transcript. System and turn-status events never
// become entries; they drive turnActive and the single running line instead.
type entry struct {
	kind        entryKind
	text        string
	toolID      string
	toolName    string
	toolStatus  string
	toolIntent  string
	toolInput   map[string]interface{}
	toolResult  map[string]interface{}
	toolPartial map[string]interface{}
	detail      string
	requestID   string
	at          time.Time
	duration    time.Duration
	// expanded is used by thinking and tool rows. Thinking starts
	// expanded while streaming and keeps the user's fold state.
	expanded bool
	// folded hides a tool card's body entirely, leaving only its header.
	folded bool
}

// New returns a chat pane bound to c and sessionID.
func New(c client.CoreClient, sessionID string) *Pane {
	p := &Pane{
		client:         c,
		id:             "chat",
		title:          "聊天",
		sessionID:      sessionID,
		streamText:     -1,
		streamThinking: -1,
		meta:           Meta{Folder: "odela"},
		stop:           make(chan struct{}),
		done:           make(chan struct{}),
		uiDraft:        make(map[string]*string),
		uiSent:         make(map[string]bool),
		uiPicked:       make(map[string]map[string]bool),
		uiFormText:     make(map[string]map[string]*string),
		uiFormCheck:    make(map[string]*bool),
		uiFormError:    make(map[string]string),
		todos:          nil,
		subagents:      make(map[string]protocol.Subagent),
		toolImages:     make(map[string][]*ui.Bitmap),
		toolDiffs:      make(map[string]*editor.DiffState),
		diffOpen:       make(map[string]*bool),
		diffPath:       make(map[string]string),
		diffWrite:      make(map[string]bool),
		btwLive:        make(map[string]string),
		btwOpen:        true,
		localHeight:    38,
		workingEffect:  settings.WorkingEffectPaperPlane,
		scrollTo:       -1,
		follow:         true,
	}
	go p.consume()
	return p
}

// SetInvalidate sets the frame request the consumer makes after each event.
// It is safe to call before or after the consumer starts.
func (p *Pane) SetInvalidate(fn func()) {
	p.mu.Lock()
	p.invalidate = fn
	p.mu.Unlock()
}

// Close stops the event consumer. The pane stays usable for its final state;
// the client's channel is left to core.
func (p *Pane) Close() error {
	p.stopOnce.Do(func() { close(p.stop) })
	<-p.done
	return nil
}

// SetSession switches the pane to another core session. It clears the old
// transcript and pending cards so the consumer cannot mix two sessions.
func (p *Pane) SetSession(id string) {
	p.mu.Lock()
	p.sessionID = id
	p.title = "聊天"
	p.entries = nil
	p.streamText, p.streamThinking = -1, -1
	p.turnActive = false
	p.abortSent = false
	p.composerFlash = composerFlashNone
	p.composerFlashAt = time.Time{}
	p.workingAt = time.Time{}
	p.commandRequest = ""
	p.queueSteering = nil
	p.queueFollowUp = nil
	p.capabilities = nil
	p.lastSeq = 0
	p.todos = nil
	p.todoOpen = false
	p.prompt = removeAllImageRefs(p.prompt, len(p.images))
	p.images = nil
	p.subagents = make(map[string]protocol.Subagent)
	p.toolImages = make(map[string][]*ui.Bitmap)
	p.toolDiffs = make(map[string]*editor.DiffState)
	p.diffOpen = make(map[string]*bool)
	p.diffPath = make(map[string]string)
	p.diffWrite = make(map[string]bool)
	p.btwRecords = nil
	p.btwLive = make(map[string]string)
	p.btwSelected = ""
	p.btwHistoryOpen = false
	p.btwAsking = false
	p.btwErr = ""
	p.btwHistoryErr = ""
	p.treeOpen = false
	p.treeEntries = nil
	p.treeLeaf = ""
	p.treeSelected = ""
	p.treeLoading = false
	p.treeLoaded = false
	p.treeBusy = false
	p.treeErr = ""
	p.treeLabelEdit = ""
	p.treeLabelDraft = ""
	p.resetRequestsLocked(nil)
	p.mu.Unlock()
	p.notifyActivity()
	p.requestFrame()
}

// SetWorkspaceHandler installs the callback that opens the workspace picker.
// It is optional: a pane embedded without a shell keeps the folder as a label.
func (p *Pane) SetWorkspaceHandler(fn func()) {
	p.mu.Lock()
	p.onWorkspace = fn
	p.mu.Unlock()
}

// SetComposerHeight binds the composer height to shell state.
func (p *Pane) SetComposerHeight(height *float32) {
	p.mu.Lock()
	p.height = height
	p.mu.Unlock()
}

func (p *Pane) composerHeight() float32 {
	if p.height != nil && *p.height > 0 {
		return *p.height
	}
	if p.localHeight <= 0 {
		return 54
	}
	return p.localHeight
}

func (p *Pane) setComposerHeight(h float32) {
	h = minf(maxf(h, 30), 420)
	if p.height != nil {
		*p.height = h
		return
	}
	p.localHeight = h
}

// SetMeta updates the composer's environment line.
func (p *Pane) SetMeta(m Meta) {
	p.mu.Lock()
	p.meta = m
	p.mu.Unlock()
}

// ID implements shell.Pane.
func (p *Pane) ID() string { return p.id }

// Kind implements shell.Pane.
func (p *Pane) Kind() protocol.PaneKind { return protocol.PaneKindChat }

// Title implements shell.Pane.
func (p *Pane) Title() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.title
}

var _ shell.Pane = (*Pane)(nil)
