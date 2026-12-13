package session

import (
	"strings"
	"time"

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
			s.lastTurnError = nil
			s.record.Status = protocol.SessionStatusWorking
			s.record.Blocked = nil
			s.record.Error = nil
		}
	case string(protocol.EventTypeTurnSettled):
		if v, err := event.AsEventTurnSettled(); err == nil {
			s.lastTurnStatus = v.Status
			s.lastTurnError = v.Error
		}
		s.activeTurn = ""
	case string(protocol.EventTypeCommandCompleted):
		// A local command finishing must not clear a finished result or an
		// outstanding user request.
		if s.activeTurn == "" &&
			s.record.Status != protocol.SessionStatusDone &&
			s.record.Status != protocol.SessionStatusError &&
			s.record.Status != protocol.SessionStatusBlocked {
			s.record.Status = protocol.SessionStatusIdle
			s.record.Blocked = nil
		}
	case string(protocol.EventTypeSessionSettled):
		settled := false
		if v, err := event.AsEventSessionSettled(); err == nil {
			settled = true
			failed := v.Reason == protocol.SettleReasonError || s.lastTurnStatus == protocol.TurnStatusFailed
			switch {
			case v.Reason == protocol.SettleReasonAborted || v.Reason == protocol.SettleReasonShutdown:
				s.record.Status = protocol.SessionStatusIdle
				s.record.Error = nil
			case failed:
				s.record.Status = protocol.SessionStatusError
				s.record.CompletionSeq++
				s.record.Error = s.lastTurnError
				if s.record.Error == nil {
					s.record.Error = genericTurnError()
				}
			case s.lastTurnStatus == protocol.TurnStatusCompleted:
				s.record.Status = protocol.SessionStatusDone
				s.record.CompletionSeq++
				s.record.Error = nil
			default:
				s.record.Status = protocol.SessionStatusIdle
				s.record.Error = nil
			}
		}
		if !settled {
			s.record.Status = protocol.SessionStatusIdle
		}
		s.record.Blocked = nil
		s.activeTurn = ""
		s.lastTurnStatus = ""
		s.lastTurnError = nil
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
				if *v.Status != protocol.SessionStatusError {
					s.record.Error = nil
				}
			}
			if v.Blocked != nil {
				s.record.Blocked = v.Blocked
			}
			if v.CompletionSeq != nil {
				s.record.CompletionSeq = *v.CompletionSeq
			}
			if v.SeenSeq != nil {
				s.record.SeenSeq = *v.SeenSeq
			}
			if v.Error != nil {
				s.record.Error = v.Error
			}
			if v.Title != nil {
				s.record.Title = v.Title
				// A extension title override is temporary; a session rename wins.
				s.hostTitle = nil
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
		// consume has already merged local follow-ups into the event; only the
		// display snapshot needs refreshing here.
		s.refreshQueueStateLocked()
	case string(protocol.EventTypeUiRequested):
		if v, err := event.AsEventUiRequested(); err == nil {
			s.addUIRequest(v.Request)
			s.refreshBlocked()
		}
	case string(protocol.EventTypeUiResolved):
		if v, err := event.AsEventUiResolved(); err == nil {
			s.removeUIRequest(v.RequestId)
			s.refreshBlocked()
		}
	case string(protocol.EventTypeUiHost):
		if v, err := event.AsEventUiHost(); err == nil {
			s.applyHostUi(v)
		}
	}
}

// refreshBlocked derives blocked from the pending UI requests. Remaining
// requests keep the session blocked; otherwise an active turn is working.
func (s *liveSession) refreshBlocked() {
	if len(s.uiRequests) == 0 {
		s.record.Blocked = nil
		if s.activeTurn != "" {
			s.record.Status = protocol.SessionStatusWorking
		} else {
			s.record.Status = protocol.SessionStatusIdle
		}
		return
	}
	request := s.uiRequests[0]
	kind := protocol.SessionBlockedKindQuestion
	if request.Kind != nil && *request.Kind == protocol.UiKindApproval {
		kind = protocol.SessionBlockedKindPermission
	}
	message := request.Title
	s.record.Status = protocol.SessionStatusBlocked
	s.record.Blocked = &protocol.SessionBlocked{Kind: kind, Message: &message}
}

func genericTurnError() *protocol.Error {
	return &protocol.Error{
		Code:      protocol.ErrorCodeInternal,
		Message:   "the turn failed",
		Retryable: false,
	}
}

func (s *liveSession) ensureStateLocked() *protocol.SessionState {
	if s.state == nil {
		s.state = &protocol.SessionState{}
	}
	return s.state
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

// mergeHistoryTools fills tools reconstructed from the native file without
// overwriting a newer live tool state. External clients may append a turn that
// this process never saw as RPC events.
func (s *liveSession) mergeHistoryTools(tools []protocol.Tool) {
	if len(tools) == 0 {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	index := make(map[string]int, len(s.tools))
	for i := range s.tools {
		index[s.tools[i].Id] = i
	}
	for _, tool := range tools {
		if i, ok := index[tool.Id]; ok {
			existing := &s.tools[i]
			if existing.Status == protocol.ToolStatusRunning && tool.Status != protocol.ToolStatusRunning {
				existing.Status = tool.Status
				existing.CompletedAt = tool.CompletedAt
			}
			if existing.Result == nil {
				existing.Result = tool.Result
			}
			if existing.Images == nil {
				existing.Images = tool.Images
			}
			if existing.Error == nil {
				existing.Error = tool.Error
			}
			if existing.Input == nil {
				existing.Input = tool.Input
			}
		} else {
			index[tool.Id] = len(s.tools)
			s.tools = append(s.tools, tool)
		}
	}
}

func (s *liveSession) addShellExecution(shell protocol.ShellExecution) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.shells {
		if s.shells[i].Id == shell.Id {
			s.shells[i] = shell
			return
		}
	}
	s.shells = append(s.shells, shell)
}

func (s *liveSession) mergeHistoryShells(shells []protocol.ShellExecution) {
	if len(shells) == 0 {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, shell := range shells {
		duplicate := false
		for _, existing := range s.shells {
			if existing.Id == shell.Id {
				duplicate = true
				break
			}
			// The live request id differs from Pi's synthesized native id;
			// the same command/output close in time is the same execution.
			delta := existing.CreatedAt.Sub(shell.CreatedAt)
			if existing.Command == shell.Command &&
				existing.Output == shell.Output &&
				delta > -5*time.Second && delta < 5*time.Second {
				duplicate = true
				break
			}
		}
		if !duplicate {
			s.shells = append(s.shells, shell)
		}
	}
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

func (s *liveSession) applyHostUi(event protocol.EventUiHost) {
	switch event.Method {
	case protocol.UiHostSetStatus:
		if event.StatusKey == nil || *event.StatusKey == "" {
			return
		}
		if event.StatusText == nil || *event.StatusText == "" {
			delete(s.hostStatuses, *event.StatusKey)
			return
		}
		s.hostStatuses[*event.StatusKey] = *event.StatusText
	case protocol.UiHostSetWidget:
		if event.WidgetKey == nil || *event.WidgetKey == "" {
			return
		}
		if event.WidgetLines == nil || len(*event.WidgetLines) == 0 {
			delete(s.hostWidgets, *event.WidgetKey)
			return
		}
		lines := append([]string(nil), (*event.WidgetLines)...)
		placement := protocol.HostWidgetPlacementUiHostAboveEditor
		if event.WidgetPlacement != nil && *event.WidgetPlacement == protocol.EventUiHostWidgetPlacementUiHostBelowEditor {
			placement = protocol.HostWidgetPlacementUiHostBelowEditor
		}
		s.hostWidgets[*event.WidgetKey] = protocol.HostWidget{Lines: lines, Placement: placement}
	case protocol.UiHostSetTitle:
		if event.Title == nil || *event.Title == "" {
			s.hostTitle = nil
			return
		}
		title := *event.Title
		s.hostTitle = &title
	}
}
