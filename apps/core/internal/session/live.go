package session

import (
	"context"
	"encoding/json"
	"errors"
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

	seq            int
	events         []protocol.Event
	messages       []protocol.Message
	tools          []protocol.Tool
	subagents      []protocol.Subagent
	commands       []protocol.SlashCommand
	uiRequests     []protocol.UiRequest
	activeTurn     string
	lastTurnStatus protocol.EventTurnSettledStatus
	lastTurnError  *protocol.Error
	state          *protocol.SessionState
	hostTitle      *string
	hostStatuses   map[string]string
	hostWidgets    map[string]protocol.HostWidget

	subscribers map[uint64]chan protocol.Event
	nextSub     uint64
	onEvent     func(protocol.Event)
	persist     func(protocol.Session)

	persistTranscript func(transcriptCache)
	deleted           bool
}

func newLive(record protocol.Session, adapter harness.Adapter, persist func(protocol.Session)) *liveSession {
	return &liveSession{
		record:       record,
		adapter:      adapter,
		seq:          record.LastSeq,
		subscribers:  make(map[uint64]chan protocol.Event),
		hostStatuses: make(map[string]string),
		hostWidgets:  make(map[string]protocol.HostWidget),
		persist:      persist,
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

// markFailed records a failed spawn as an unread error result.
func (s *liveSession) markFailed(cause error) {
	s.mu.Lock()
	s.record.Status = protocol.SessionStatusError
	s.record.Connected = false
	s.record.Blocked = nil
	s.record.CompletionSeq++
	message := "the harness failed to start"
	if cause != nil && cause.Error() != "" {
		message = cause.Error()
	}
	s.record.Error = &protocol.Error{
		Code:      protocol.ErrorCodeHarnessUnavailable,
		Message:   message,
		Retryable: false,
	}
	record := s.record
	s.mu.Unlock()
	s.save(record)
}

// markSeen acknowledges finished work up to completionSeq. done and error
// remain until the acknowledgement reaches the latest completion, so a stale
// client cannot clear a newer result. Repeating a seen is a no-op.
func (s *liveSession) markSeen(completionSeq int) error {
	ack := completionSeq
	if ack < 0 {
		ack = 0
	}
	s.mu.Lock()
	if ack > s.record.CompletionSeq {
		ack = s.record.CompletionSeq
	}
	changed := false
	if ack > s.record.SeenSeq {
		s.record.SeenSeq = ack
		changed = true
	}
	if (s.record.Status == protocol.SessionStatusDone || s.record.Status == protocol.SessionStatusError) &&
		s.record.SeenSeq >= s.record.CompletionSeq {
		s.record.Status = protocol.SessionStatusIdle
		s.record.Blocked = nil
		s.record.Error = nil
		changed = true
	}
	record := s.record
	s.mu.Unlock()
	if !changed {
		return nil
	}
	return s.emitStatus(record)
}

// emitStatus publishes the record's status and unread bookkeeping without
// involving a harness frame. The event is durable so reconnecting clients see
// the same state as session.list.
func (s *liveSession) emitStatus(record protocol.Session) error {
	status := record.Status
	completionSeq := record.CompletionSeq
	seenSeq := record.SeenSeq
	var event protocol.Event
	if err := event.FromEventSessionUpdated(protocol.EventSessionUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       record.Id,
		Status:          &status,
		CompletionSeq:   &completionSeq,
		SeenSeq:         &seenSeq,
		Error:           record.Error,
		Title:           record.Title,
		Model:           record.Model,
		Blocked:         record.Blocked,
		Type:            protocol.EventTypeSessionUpdated,
	}); err != nil {
		return err
	}
	s.consume(event)
	return nil
}

// emitDeleted publishes the terminal tombstone after the persisted record is
// removed, so list clients drop the session without waiting for a poll.
func (s *liveSession) emitDeleted(record protocol.Session) {
	var event protocol.Event
	if err := event.FromEventSessionDeleted(protocol.EventSessionDeleted{
		ProtocolVersion: protocol.V1,
		SessionId:       record.Id,
		Type:            protocol.EventTypeSessionDeleted,
	}); err != nil {
		return
	}
	s.consume(event)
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
	if cache.Commands != nil {
		s.commands = append([]protocol.SlashCommand(nil), cache.Commands...)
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
	s.record.Connected = true
	if s.record.Status != protocol.SessionStatusDone && s.record.Status != protocol.SessionStatusError {
		s.record.Status = protocol.SessionStatusIdle
	}
	s.record.Blocked = nil
	s.lastTurnStatus = ""
	s.lastTurnError = nil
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
	s.record.Connected = false
	if s.record.Status != protocol.SessionStatusDone && s.record.Status != protocol.SessionStatusError {
		s.record.Status = protocol.SessionStatusIdle
	}
	s.record.Blocked = nil
	record := s.record
	deleted := s.deleted
	s.mu.Unlock()
	if !deleted {
		s.save(record)
		s.cancelPendingUI()
		_ = s.emitStatus(s.currentRecord())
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
	disc, err := cmd.Discriminator()
	if err != nil {
		return err
	}
	if disc == string(protocol.CommandTypePrompt) {
		s.mu.Lock()
		if s.record.Status != protocol.SessionStatusWorking {
			s.record.Status = protocol.SessionStatusWorking
		}
		s.record.Blocked = nil
		s.mu.Unlock()
	}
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
	transient := isTransientEvent(stamped)
	if !transient {
		s.events = append(s.events, stamped)
	}
	s.apply(stamped)
	s.record.LastSeq = s.seq
	settled := !transient && isSettled(stamped)
	persistRecord := settled || (!transient && isDurableStateEvent(stamped))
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
	if persistRecord {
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

func isTransientEvent(event protocol.Event) bool {
	disc, err := event.Discriminator()
	return err == nil && disc == string(protocol.EventTypeShellUpdated)
}

func isSettled(event protocol.Event) bool {
	disc, err := event.Discriminator()
	return err == nil && disc == string(protocol.EventTypeSessionSettled)
}

// isDurableStateEvent marks events that change the session record even when no
// agent turn or session.settled follows.
func isDurableStateEvent(event protocol.Event) bool {
	disc, err := event.Discriminator()
	if err != nil {
		return false
	}
	switch disc {
	case string(protocol.EventTypeCommandCompleted), string(protocol.EventTypeSessionUpdated):
		return true
	default:
		return false
	}
}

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
