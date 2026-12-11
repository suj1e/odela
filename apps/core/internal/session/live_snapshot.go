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
				s.adoptStateLocked(state)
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
	if s.hostTitle != nil || len(s.hostStatuses) > 0 || len(s.hostWidgets) > 0 {
		statuses := make(map[string]string, len(s.hostStatuses))
		for key, value := range s.hostStatuses {
			statuses[key] = value
		}
		widgets := make(map[string]protocol.HostWidget, len(s.hostWidgets))
		for key, widget := range s.hostWidgets {
			widgets[key] = protocol.HostWidget{
				Lines:     append([]string(nil), widget.Lines...),
				Placement: widget.Placement,
			}
		}
		hostUi := protocol.HostUi{Statuses: &statuses, Widgets: &widgets}
		if s.hostTitle != nil {
			title := *s.hostTitle
			hostUi.Title = &title
		}
		snapshot.HostUi = &hostUi
	}
	if s.adapter != nil {
		capabilities := workspaceCapabilities(s.adapter.Capabilities())
		snapshot.Capabilities = &capabilities
	}
	return snapshot
}

func workspaceCapabilities(c harness.Capabilities) protocol.HarnessCapabilities {
	return protocol.HarnessCapabilities{
		Commands:        c.Commands,
		CommandOutput:   c.CommandOutput,
		Queue:           c.Queue,
		Steer:           boolPointer(c.Steer),
		FollowUp:        boolPointer(c.FollowUp),
		QueueRemove:     boolPointer(c.QueueRemove || c.FollowUp),
		QueuePromote:    boolPointer(c.QueuePromote || c.FollowUp),
		QueueClear:      boolPointer(c.QueueClear || c.FollowUp),
		SessionTree:     c.SessionTree,
		Branch:          c.Branch,
		Fork:            c.Fork,
		Goals:           c.Goals,
		Btw:             c.Btw,
		Auth:            c.Auth,
		ModelPicker:     c.ModelPicker,
		WordPrediction:  c.WordPrediction,
		Subagents:       c.Subagents,
		HostTools:       c.HostTools,
		Resume:          c.Resume,
		Compaction:      c.Compaction,
		LiveVoice:       c.LiveVoice,
		Dictation:       c.Dictation,
		RuntimeControl:  boolPointer(c.RuntimeControl),
		RuntimeControls: runtimeControls(c.RuntimeControls),
		Shell:           boolPointer(c.Shell),
	}
}

// subscribe replays events after fromSeq, then streams live events. The
// returned cancel function must be called to release the subscription.

func runtimeControls(ops []protocol.CommandSessionControlOp) *[]protocol.HarnessCapabilitiesRuntimeControls {
	values := make([]protocol.HarnessCapabilitiesRuntimeControls, len(ops))
	for i, op := range ops {
		values[i] = protocol.HarnessCapabilitiesRuntimeControls(op)
	}
	return &values
}

func boolPointer(value bool) *bool {
	return &value
}
