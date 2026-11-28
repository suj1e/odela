package session

import (
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func (s *liveSession) apply(event protocol.Event) {
	disc, err := event.Discriminator()
	if err != nil {
		return
	}
	switch disc {
	case string(protocol.EventTypeTurnStarted):
		if v, err := event.AsEventTurnStarted(); err == nil {
			s.activeTurn = v.TurnId
			s.lastTurnStatus = ""
			s.record.Status = protocol.SessionStatusWorking
			s.record.Blocked = nil
		}
	case string(protocol.EventTypeTurnSettled):
		if v, err := event.AsEventTurnSettled(); err == nil {
			s.lastTurnStatus = v.Status
		}
		s.activeTurn = ""
	case string(protocol.EventTypeCommandCompleted):
		if s.activeTurn == "" {
			s.record.Status = protocol.SessionStatusIdle
			s.record.Blocked = nil
		}
	case string(protocol.EventTypeSessionSettled):
		if v, err := event.AsEventSessionSettled(); err == nil {
			switch {
			case v.Reason == protocol.SettleReasonError || s.lastTurnStatus == protocol.TurnStatusFailed:
				s.record.Status = protocol.SessionStatusError
			case v.Reason == protocol.SettleReasonIdle && s.lastTurnStatus == protocol.TurnStatusCompleted:
				s.record.Status = protocol.SessionStatusDone
			default:
				s.record.Status = protocol.SessionStatusIdle
			}
		} else {
			s.record.Status = protocol.SessionStatusIdle
		}
		s.record.Blocked = nil
		s.activeTurn = ""
		s.lastTurnStatus = ""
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
	case string(protocol.EventTypeCommandsUpdated):
		if v, err := event.AsEventCommandsUpdated(); err == nil {
			s.commands = append([]protocol.SlashCommand(nil), v.Commands...)
		}
	case string(protocol.EventTypeSessionUpdated):
		if v, err := event.AsEventSessionUpdated(); err == nil {
			if v.Status != nil {
				s.record.Status = *v.Status
				if *v.Status != protocol.SessionStatusBlocked {
					s.record.Blocked = nil
				}
			}
			if v.Blocked != nil {
				s.record.Blocked = v.Blocked
			}
			if v.Title != nil {
				s.record.Title = v.Title
			}
			if v.Model != nil {
				s.record.Model = v.Model
				s.ensureStateLocked().Model = v.Model
			}
			if v.ThinkingLevel != nil {
				s.ensureStateLocked().ThinkingLevel = v.ThinkingLevel
			}
		}
	case string(protocol.EventTypeQueueUpdated):
		if v, err := event.AsEventQueueUpdated(); err == nil {
			queued := map[string]interface{}{
				"steering": v.Steering,
				"followUp": v.FollowUp,
			}
			s.ensureStateLocked().QueuedMessages = &queued
		}
	case string(protocol.EventTypeUiRequested):
		if v, err := event.AsEventUiRequested(); err == nil {
			s.addUIRequest(v.Request)
			s.record.Status = protocol.SessionStatusBlocked
			kind := protocol.SessionBlockedKindQuestion
			if v.Request.Kind != nil && *v.Request.Kind == protocol.UiKindApproval {
				kind = protocol.SessionBlockedKindPermission
			}
			message := v.Request.Title
			s.record.Blocked = &protocol.SessionBlocked{Kind: kind, Message: &message}
		}
	case string(protocol.EventTypeUiResolved):
		if v, err := event.AsEventUiResolved(); err == nil {
			s.removeUIRequest(v.RequestId)
			s.record.Blocked = nil
			if !s.record.Connected {
				s.record.Status = protocol.SessionStatusBlocked
			} else if s.activeTurn != "" {
				s.record.Status = protocol.SessionStatusWorking
			} else {
				s.record.Status = protocol.SessionStatusIdle
			}
		}
	}
}

func (s *liveSession) ensureStateLocked() *protocol.SessionState {
	if s.state == nil {
		s.state = &protocol.SessionState{}
	}
	return s.state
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
