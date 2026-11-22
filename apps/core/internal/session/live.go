package session

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// ErrProcessGone is returned when a command targets a session whose harness
// process is not running.
var ErrProcessGone = errors.New("session: harness process is not running")

type liveSession struct {
	mu      sync.Mutex
	record  protocol.Session
	adapter harness.Adapter
	process harness.Process

	seq        int
	events     []protocol.Event
	messages   []protocol.Message
	tools      []protocol.Tool
	subagents  []protocol.Subagent
	uiRequests []protocol.UiRequest
	activeTurn string
	state      *protocol.SessionState

	subscribers map[uint64]chan protocol.Event
	nextSub     uint64
	onEvent     func(protocol.Event)
	persist     func(protocol.Session)

	persistTranscript func(transcriptCache)
	deleted           bool
}

func newLive(record protocol.Session, adapter harness.Adapter, persist func(protocol.Session)) *liveSession {
	return &liveSession{
		record:      record,
		adapter:     adapter,
		seq:         record.LastSeq,
		subscribers: make(map[uint64]chan protocol.Event),
		persist:     persist,
	}
}

// currentRecord returns the record with a fresh LastSeq under the session lock.
func (s *liveSession) currentRecord() protocol.Session {
	s.mu.Lock()
	defer s.mu.Unlock()
	record := s.record
	record.LastSeq = s.seq
	return record
}

// markFailed records a failed spawn.
func (s *liveSession) markFailed() {
	s.mu.Lock()
	s.record.Status = protocol.SessionStatusFailed
	record := s.record
	s.mu.Unlock()
	s.save(record)
}

// setNativeSessionFile records the path reported by the harness after spawn.
func (s *liveSession) setNativeSessionFile(path string) {
	if path == "" {
		return
	}
	s.mu.Lock()
	value := path
	s.record.NativeSessionFile = &value
	record := s.record
	s.mu.Unlock()
	s.save(record)
}

// restore seeds a restarted session from its transcript cache.
func (s *liveSession) restore(cache transcriptCache) {
	s.mu.Lock()
	if cache.Messages != nil {
		s.messages = append([]protocol.Message(nil), cache.Messages...)
	}
	if cache.Tools != nil {
		s.tools = append([]protocol.Tool(nil), cache.Tools...)
		now := time.Now().UTC()
		for i := range s.tools {
			if s.tools[i].Status != protocol.ToolStatusRunning {
				continue
			}
			s.tools[i].Status = protocol.ToolStatusCancelled
			s.tools[i].CompletedAt = &now
		}
	}
	if cache.Subagents != nil {
		s.subagents = append([]protocol.Subagent(nil), cache.Subagents...)
		now := time.Now().UTC()
		for i := range s.subagents {
			if s.subagents[i].Status == protocol.SubagentStatusRunning || s.subagents[i].Status == protocol.SubagentStatusPending {
				s.subagents[i].Status = protocol.SubagentStatusAborted
				s.subagents[i].UpdatedAt = now
			}
		}
	}
	// Pending UI belongs to a live harness process. A restarted core cannot
	// answer the old process's approvals, so never restore them.
	if cache.State != nil {
		s.state = cache.State
	}
	if cache.LastSeq > s.seq {
		s.seq = cache.LastSeq
	}
	if s.seq > s.record.LastSeq {
		s.record.LastSeq = s.seq
	}
	s.mu.Unlock()
}

// refreshState copies live harness state when the process supports it.
func (s *liveSession) refreshState(process harness.Process) {
	reporter, ok := process.(harness.StateReporter)
	if !ok {
		return
	}
	if state := reporter.State(); state != nil {
		s.mu.Lock()
		s.state = state
		s.mu.Unlock()
	}
}

func (s *liveSession) processInstance() harness.Process {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.process
}

func (s *liveSession) attach(process harness.Process, history []protocol.Message) {
	s.cancelPendingUI()
	s.mu.Lock()
	s.process = process
	s.record.Status = protocol.SessionStatusIdle
	if history != nil {
		s.messages = append([]protocol.Message(nil), history...)
	}
	cache := s.cacheLocked()
	record := s.record
	s.mu.Unlock()
	s.save(record)
	if s.persistTranscript != nil {
		s.persistTranscript(cache)
	}
}

func (s *liveSession) detach() {
	s.detachProcess(nil)
}

// detachProcess clears the process only when it is still the one that ended.
// A restarted harness must not be detached by its predecessor's pump.
func (s *liveSession) detachProcess(process harness.Process) {
	s.mu.Lock()
	if process != nil && s.process != process {
		s.mu.Unlock()
		return
	}
	s.process = nil
	s.record.Status = protocol.SessionStatusDisconnected
	record := s.record
	deleted := s.deleted
	s.mu.Unlock()
	if !deleted {
		s.save(record)
		s.cancelPendingUI()
	}
}

// cancelPendingUI resolves requests owned by a harness process that is gone.
// Without it a cached approval outlives the process and can never be answered.
func (s *liveSession) cancelPendingUI() {
	s.mu.Lock()
	requests := append([]protocol.UiRequest(nil), s.uiRequests...)
	if len(requests) == 0 {
		s.mu.Unlock()
		return
	}
	s.uiRequests = nil
	cache := s.cacheLocked()
	s.mu.Unlock()
	if s.persistTranscript != nil {
		s.persistTranscript(cache)
	}
	for _, req := range requests {
		var event protocol.Event
		if err := event.FromEventUiResolved(protocol.EventUiResolved{
			ProtocolVersion: protocol.V1,
			SessionId:       s.record.Id,
			RequestId:       req.Id,
			Resolution:      protocol.UiResolutionCancelled,
			Type:            protocol.EventTypeUiResolved,
		}); err != nil {
			continue
		}
		s.consume(event)
	}
}

func (s *liveSession) send(ctx context.Context, cmd protocol.Command) error {
	process := s.processInstance()
	if process == nil {
		return ErrProcessGone
	}
	if err := process.Send(ctx, cmd); err != nil {
		return err
	}
	s.mu.Lock()
	if s.record.Status != protocol.SessionStatusRunning {
		s.record.Status = protocol.SessionStatusRunning
	}
	s.mu.Unlock()
	return nil
}

// consume stamps one adapter event with the next session seq, records it and
// fans it out to subscribers.
func (s *liveSession) consume(event protocol.Event) {
	s.mu.Lock()
	s.seq++
	stamped, err := stamp(event, s.record.Id, s.seq)
	if err != nil {
		s.mu.Unlock()
		return
	}
	s.events = append(s.events, stamped)
	s.apply(stamped)
	s.record.LastSeq = s.seq
	settled := isSettled(stamped)
	var cache transcriptCache
	cacheable := cachesTranscript(stamped)
	if cacheable {
		cache = s.cacheLocked()
	}
	record := s.record
	for id, ch := range s.subscribers {
		select {
		case ch <- stamped:
		default:
			// A slow client degrades to snapshot mode on reconnect.
			close(ch)
			delete(s.subscribers, id)
		}
	}
	notify := s.onEvent
	s.mu.Unlock()
	if settled {
		s.save(record)
	}
	if cacheable && s.persistTranscript != nil {
		s.persistTranscript(cache)
	}
	if notify != nil {
		notify(stamped)
	}
}

// cacheLocked copies the restart-safe subset of session state.
func (s *liveSession) cacheLocked() transcriptCache {
	return transcriptCache{
		Messages:   append([]protocol.Message(nil), s.messages...),
		Tools:      append([]protocol.Tool(nil), s.tools...),
		Subagents:  append([]protocol.Subagent(nil), s.subagents...),
		UiRequests: append([]protocol.UiRequest(nil), s.uiRequests...),
		State:      s.state,
		LastSeq:    s.seq,
	}
}

func isSettled(event protocol.Event) bool {
	disc, err := event.Discriminator()
	return err == nil && disc == string(protocol.EventTypeSessionSettled)
}

func (s *liveSession) apply(event protocol.Event) {
	disc, err := event.Discriminator()
	if err != nil {
		return
	}
	switch disc {
	case string(protocol.EventTypeTurnStarted):
		if v, err := event.AsEventTurnStarted(); err == nil {
			s.activeTurn = v.TurnId
			s.record.Status = protocol.SessionStatusRunning
		}
	case string(protocol.EventTypeTurnSettled):
		s.activeTurn = ""
	case string(protocol.EventTypeSessionSettled):
		s.record.Status = protocol.SessionStatusIdle
		s.activeTurn = ""
	case string(protocol.EventTypeMessageCompleted):
		if v, err := event.AsEventMessageCompleted(); err == nil {
			s.messages = append(s.messages, v.Message)
			if v.Message.Role == protocol.MessageRoleUser && (s.record.Title == nil || *s.record.Title == "") {
				if title := titleFromMessage(v.Message); title != "" {
					s.record.Title = &title
				}
			}
		}
	case string(protocol.EventTypeToolStarted):
		if v, err := event.AsEventToolStarted(); err == nil {
			s.upsertTool(v.Tool)
		}
	case string(protocol.EventTypeToolUpdated):
		if v, err := event.AsEventToolUpdated(); err == nil {
			s.upsertTool(v.Tool)
		}
	case string(protocol.EventTypeToolCompleted):
		if v, err := event.AsEventToolCompleted(); err == nil {
			s.upsertTool(v.Tool)
		}
	case string(protocol.EventTypeSubagentUpdated):
		if v, err := event.AsEventSubagentUpdated(); err == nil {
			s.upsertSubagent(v.Subagent)
		}
	case string(protocol.EventTypeUiRequested):
		if v, err := event.AsEventUiRequested(); err == nil {
			s.addUIRequest(v.Request)
		}
	case string(protocol.EventTypeUiResolved):
		if v, err := event.AsEventUiResolved(); err == nil {
			s.removeUIRequest(v.RequestId)
		}
	}
}

func (s *liveSession) upsertSubagent(subagent protocol.Subagent) {
	for i := range s.subagents {
		if s.subagents[i].Id == subagent.Id {
			s.subagents[i] = subagent
			return
		}
	}
	s.subagents = append(s.subagents, subagent)
}

func (s *liveSession) upsertTool(tool protocol.Tool) {
	for i := range s.tools {
		if s.tools[i].Id == tool.Id {
			s.tools[i] = tool
			return
		}
	}
	s.tools = append(s.tools, tool)
}

func (s *liveSession) addUIRequest(request protocol.UiRequest) {
	s.removeUIRequest(request.Id)
	s.uiRequests = append(s.uiRequests, request)
}

func (s *liveSession) removeUIRequest(id string) {
	for i := range s.uiRequests {
		if s.uiRequests[i].Id == id {
			s.uiRequests = append(s.uiRequests[:i], s.uiRequests[i+1:]...)
			return
		}
	}
}

func (s *liveSession) snapshot() protocol.SessionSnapshot {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.snapshotLocked()
}

func (s *liveSession) snapshotLocked() protocol.SessionSnapshot {
	if s.process != nil {
		if reporter, ok := s.process.(harness.StateReporter); ok {
			if state := reporter.State(); state != nil {
				s.state = state
			}
		}
	}
	record := s.record
	record.LastSeq = s.seq
	subagents := append([]protocol.Subagent(nil), s.subagents...)
	snapshot := protocol.SessionSnapshot{
		Session:    record,
		Seq:        s.seq,
		Messages:   append([]protocol.Message(nil), s.messages...),
		Tools:      append([]protocol.Tool(nil), s.tools...),
		Subagents:  &subagents,
		UiRequests: append([]protocol.UiRequest(nil), s.uiRequests...),
	}
	if s.activeTurn != "" {
		turnID := s.activeTurn
		snapshot.ActiveTurnId = &turnID
	}
	if s.state != nil {
		snapshot.State = s.state
	}
	return snapshot
}

// subscribe replays events after fromSeq, then streams live events. The
// returned cancel function must be called to release the subscription.
func (s *liveSession) subscribe(fromSeq int) (<-chan protocol.Event, func()) {
	s.mu.Lock()
	defer s.mu.Unlock()
	buffer := len(s.events) + 64
	ch := make(chan protocol.Event, buffer)
	for _, event := range s.events {
		seq := eventSeq(event)
		if seq > fromSeq {
			ch <- event
		}
	}
	id := s.nextSub
	s.nextSub++
	s.subscribers[id] = ch
	return ch, func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		if existing, ok := s.subscribers[id]; ok {
			close(existing)
			delete(s.subscribers, id)
		}
	}
}

func (s *liveSession) save(record protocol.Session) {
	s.mu.Lock()
	deleted := s.deleted
	s.mu.Unlock()
	if deleted || s.persist == nil {
		return
	}
	s.persist(record)
}

// persistCache writes the cached transcript without waiting for another event.
func (s *liveSession) persistCache() {
	s.mu.Lock()
	if s.process != nil {
		if reporter, ok := s.process.(harness.StateReporter); ok {
			if state := reporter.State(); state != nil {
				s.state = state
			}
		}
	}
	cache := s.cacheLocked()
	deleted := s.deleted
	s.mu.Unlock()
	if !deleted && s.persistTranscript != nil {
		s.persistTranscript(cache)
	}
}

func eventSeq(event protocol.Event) int {
	raw, err := event.MarshalJSON()
	if err != nil {
		return 0
	}
	var envelope struct {
		Seq int `json:"seq"`
	}
	if err := json.Unmarshal(raw, &envelope); err != nil {
		return 0
	}
	return envelope.Seq
}

// titleFromMessage takes the first user prompt as the session title until a
// harness supplies its own. It is intentionally cheap and deterministic.
func titleFromMessage(message protocol.Message) string {
	var parts []string
	for _, part := range message.Parts {
		if part.Text == nil || part.Type != protocol.MessagePartTypeText {
			continue
		}
		if text := strings.Join(strings.Fields(*part.Text), " "); text != "" {
			parts = append(parts, text)
		}
	}
	title := strings.Join(parts, " ")
	runes := []rune(title)
	if len(runes) > 48 {
		title = strings.TrimSpace(string(runes[:48])) + "…"
	}
	return title
}
