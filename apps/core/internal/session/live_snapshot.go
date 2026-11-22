package session

import (
	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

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
	commands := append([]protocol.SlashCommand(nil), s.commands...)
	snapshot := protocol.SessionSnapshot{
		Session:    record,
		Seq:        s.seq,
		Messages:   append([]protocol.Message(nil), s.messages...),
		Tools:      append([]protocol.Tool(nil), s.tools...),
		Subagents:  &subagents,
		Commands:   &commands,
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
