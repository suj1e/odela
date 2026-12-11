package session

import (
	"context"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// pendingPrompt is a follow-up prompt owned by core while the harness turn is
// active. Pi has no per-message queue editing RPC, so core holds these prompts
// itself and only hands the first one to Pi after the turn settles.
type pendingPrompt struct {
	Text   string
	Images []protocol.PromptImage
}

func (s *liveSession) adoptStateLocked(state *protocol.SessionState) {
	s.state = state
	s.adoptPiQueueLocked(state)
	s.refreshQueueStateLocked()
}

func (s *liveSession) adoptPiQueueLocked(state *protocol.SessionState) {
	if state == nil || state.QueuedMessages == nil {
		return
	}
	queued := *state.QueuedMessages
	if value, ok := queued["steering"]; ok {
		s.piSteering = stringValues(value)
	}
	if value, ok := queued["followUp"]; ok {
		s.piFollowUp = stringValues(value)
	}
}

func stringValues(value any) []string {
	switch values := value.(type) {
	case []string:
		return append([]string(nil), values...)
	case []any:
		result := make([]string, 0, len(values))
		for _, item := range values {
			if text, ok := item.(string); ok {
				result = append(result, text)
			}
		}
		return result
	default:
		return nil
	}
}

func (s *liveSession) refreshQueueStateLocked() {
	steering := make([]string, 0, len(s.piSteering))
	steering = append(steering, s.piSteering...)
	followUp := make([]string, 0, len(s.localQueue)+len(s.piFollowUp))
	for _, pending := range s.localQueue {
		followUp = append(followUp, pending.Text)
	}
	followUp = append(followUp, s.piFollowUp...)
	queued := map[string]interface{}{
		"steering": steering,
		"followUp": followUp,
	}
	s.ensureStateLocked().QueuedMessages = &queued
}

func (s *liveSession) queueEventLocked() protocol.Event {
	steering := make([]string, 0, len(s.piSteering))
	steering = append(steering, s.piSteering...)
	followUp := make([]string, 0, len(s.localQueue)+len(s.piFollowUp))
	for _, pending := range s.localQueue {
		followUp = append(followUp, pending.Text)
	}
	followUp = append(followUp, s.piFollowUp...)
	var event protocol.Event
	_ = event.FromEventQueueUpdated(protocol.EventQueueUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       s.record.Id,
		Steering:        steering,
		FollowUp:        followUp,
		Type:            protocol.EventTypeQueueUpdated,
	})
	return event
}

// emitQueueUpdated publishes a core-owned queue change. It deliberately does
// not go through consume: adapter queue_update frames only carry Pi's queue,
// while this event already contains the merged local + Pi view.
func (s *liveSession) emitQueueUpdated() {
	s.mu.Lock()
	if s.deleted {
		s.mu.Unlock()
		return
	}
	s.refreshQueueStateLocked()
	s.seq++
	stamped, err := stamp(s.queueEventLocked(), s.record.Id, s.seq)
	if err != nil {
		s.mu.Unlock()
		return
	}
	s.events = append(s.events, stamped)
	s.record.LastSeq = s.seq
	for id, ch := range s.subscribers {
		select {
		case ch <- stamped:
		default:
			close(ch)
			delete(s.subscribers, id)
		}
	}
	notify := s.onEvent
	s.mu.Unlock()
	if notify != nil {
		notify(stamped)
	}
}

func (s *liveSession) enqueuePrompt(cmd protocol.CommandPrompt) {
	pending := pendingPrompt{Text: cmd.Text}
	if cmd.Images != nil {
		pending.Images = append([]protocol.PromptImage(nil), (*cmd.Images)...)
	}
	s.mu.Lock()
	s.localQueue = append(s.localQueue, pending)
	s.mu.Unlock()
	s.emitQueueUpdated()
}

func (s *liveSession) promptActive() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.activeTurn != "" || s.record.Status == protocol.SessionStatusWorking
}

func (s *liveSession) shouldQueuePrompt() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.activeTurn != "" ||
		s.record.Status == protocol.SessionStatusWorking ||
		len(s.localQueue) > 0
}

// takeLocalFollowUp removes the first local follow-up matching text.
func (s *liveSession) takeLocalFollowUp(text string) (pendingPrompt, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i, pending := range s.localQueue {
		if pending.Text != text {
			continue
		}
		s.localQueue = append(s.localQueue[:i], s.localQueue[i+1:]...)
		return pending, true
	}
	return pendingPrompt{}, false
}

// takeNextLocalPrompt removes the first queued prompt when no turn is active.
func (s *liveSession) takeNextLocalPrompt() (pendingPrompt, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.activeTurn != "" || len(s.localQueue) == 0 {
		return pendingPrompt{}, false
	}
	pending := s.localQueue[0]
	s.localQueue = s.localQueue[1:]
	return pending, true
}

func (s *liveSession) restoreLocalPrompt(pending pendingPrompt) {
	s.mu.Lock()
	s.localQueue = append([]pendingPrompt{pending}, s.localQueue...)
	s.mu.Unlock()
	s.emitQueueUpdated()
}

func (s *liveSession) sendQueuedPrompt(ctx context.Context, pending pendingPrompt, behavior *protocol.CommandPromptStreamingBehavior) error {
	id, err := newID()
	if err != nil {
		return err
	}
	cmd := protocol.CommandPrompt{
		Id:                id,
		ProtocolVersion:   protocol.V1,
		SessionId:         s.record.Id,
		Text:              pending.Text,
		Type:              protocol.CommandTypePrompt,
		StreamingBehavior: behavior,
	}
	if len(pending.Images) > 0 {
		images := append([]protocol.PromptImage(nil), pending.Images...)
		cmd.Images = &images
	}
	return s.send(ctx, commandOf(cmd))
}

func shouldFlushQueue(event protocol.Event) bool {
	settled, err := event.AsEventSessionSettled()
	if err != nil {
		return false
	}
	return settled.Reason != protocol.SettleReasonAborted &&
		settled.Reason != protocol.SettleReasonShutdown
}

// flushLocalQueue hands one owned prompt to Pi after a completed turn. The
// next prompt is only sent when that turn settles, preserving FIFO order.
func (m *Manager) flushLocalQueue(live *liveSession) {
	pending, ok := live.takeNextLocalPrompt()
	if !ok {
		return
	}
	live.emitQueueUpdated()
	behavior := protocol.PromptStreamingBehaviorFollowUp
	if err := live.sendQueuedPrompt(context.Background(), pending, &behavior); err != nil {
		live.restoreLocalPrompt(pending)
	}
}
