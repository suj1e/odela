package service

import (
	"encoding/json"

	"github.com/suj1e/odela/apps/core/internal/hc"
	"github.com/suj1e/odela/apps/core/internal/model"
)

const (
	reasonNoStatus        = "no_status"
	reasonTerminalMissing = "terminal_missing"
)

// statusValue is the nullable status plus optional absence reason.
type statusValue struct {
	Status *model.BotStatus
	Reason string
}

func (s statusValue) equal(other statusValue) bool {
	if s.Reason != other.Reason {
		return false
	}
	if s.Status == nil || other.Status == nil {
		return s.Status == nil && other.Status == nil
	}
	return *s.Status == *other.Status
}

func mapStatus(state string) (model.BotStatus, bool) {
	switch state {
	case "idle":
		return model.StatusIdle, true
	case "working":
		return model.StatusWorking, true
	case "done":
		return model.StatusDone, true
	case "blocked":
		return model.StatusBlocked, true
	case "error":
		return model.StatusError, true
	default:
		return "", false
	}
}

// statusValueFromStatus maps official OSC 7501 Status records (nil or unknown
// state never becomes a sixth status: it is null + reason).
func statusValueFromStatus(status *hc.Status) statusValue {
	if status == nil {
		return statusValue{Reason: reasonNoStatus}
	}
	mapped, ok := mapStatus(status.State)
	if !ok {
		return statusValue{Reason: reasonNoStatus}
	}
	return statusValue{Status: model.StatusPtr(mapped)}
}

func statusValueFromTerminal(terminal hc.Terminal) statusValue {
	if terminal.State != "live" {
		return statusValue{Reason: reasonTerminalMissing}
	}
	return statusValueFromStatus(terminal.Status)
}

// OnHCSnapshot applies the official events.subscribe snapshot (also after a
// reconnect/missed resubscribe) to every tracked Bot's status cache.
func (s *Service) OnHCSnapshot(terminals []hc.Terminal) {
	byRef := make(map[string]hc.Terminal, len(terminals))
	for _, terminal := range terminals {
		byRef[terminal.Address] = terminal
	}
	metas, err := s.store.ListMeta()
	if err != nil {
		s.logger.Warn("status snapshot list bots failed", "err", err)
		return
	}
	for _, meta := range metas {
		val := statusValue{Reason: reasonTerminalMissing}
		if meta.TerminalRef != "" {
			if terminal, ok := byRef[meta.TerminalRef]; ok {
				val = statusValueFromTerminal(terminal)
			}
		}
		s.updateStatus(meta.ID, val, true)
	}
}

type statusEventData struct {
	Status *hc.Status `json:"status"`
}

// OnHCEvent applies one official hc event notification for a tracked Bot.
func (s *Service) OnHCEvent(ev hc.Event) {
	switch ev.Type {
	case "status":
		var data statusEventData
		if len(ev.Data) > 0 && json.Unmarshal(ev.Data, &data) != nil {
			return
		}
		botID, ok := s.botIDByTerminal(ev.Terminal)
		if !ok {
			return
		}
		s.updateStatus(botID, statusValueFromStatus(data.Status), true)
	case "finished", "removed", "lost":
		botID, ok := s.botIDByTerminal(ev.Terminal)
		if !ok {
			return
		}
		s.updateStatus(botID, statusValue{Reason: reasonTerminalMissing}, true)
	case "created":
		var terminal hc.Terminal
		if len(ev.Data) == 0 || json.Unmarshal(ev.Data, &terminal) != nil {
			return
		}
		if terminal.Address == "" {
			terminal.Address = ev.Terminal
		}
		botID, ok := s.botIDByTerminal(terminal.Address)
		if !ok {
			return
		}
		s.updateStatus(botID, statusValueFromTerminal(terminal), true)
	}
}

func (s *Service) botIDByTerminal(ref string) (string, bool) {
	if ref == "" {
		return "", false
	}
	metas, err := s.store.ListMeta()
	if err != nil {
		return "", false
	}
	for _, meta := range metas {
		if meta.TerminalRef == ref {
			return meta.ID, true
		}
	}
	return "", false
}

// updateStatus stores val and publishes bot.status on change.
func (s *Service) updateStatus(botID string, val statusValue, publish bool) {
	s.statusMu.Lock()
	old, known := s.statuses[botID]
	s.statuses[botID] = val
	s.statusMu.Unlock()
	if !publish || (known && old.equal(val)) {
		return
	}
	s.hub.Publish(model.Event{
		Type:   model.EventBotStatus,
		TS:     model.NowTimestamp(),
		BotID:  botID,
		Status: val.Status,
		Reason: val.Reason,
	})
}

func (s *Service) removeStatus(botID string) {
	s.statusMu.Lock()
	delete(s.statuses, botID)
	s.statusMu.Unlock()
}

func (s *Service) currentStatus(meta model.BotMeta) statusValue {
	if meta.TerminalRef == "" {
		return statusValue{Reason: reasonTerminalMissing}
	}
	s.statusMu.Lock()
	val, ok := s.statuses[meta.ID]
	s.statusMu.Unlock()
	if !ok {
		return statusValue{Reason: reasonTerminalMissing}
	}
	return val
}
