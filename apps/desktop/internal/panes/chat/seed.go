package chat

import (
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Seed fills the transcript from an authoritative session snapshot. It does
// nothing when the pane already shows a transcript at the same or a later
// sequence, so reconnect cannot duplicate turns. A snapshot ahead of the
// transcript replaces it, as the snapshot is the source of truth.
func (p *Pane) Seed(snapshot protocol.SessionSnapshot) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	if snapshot.Session.Id != "" && p.sessionID != "" && snapshot.Session.Id != p.sessionID {
		return false
	}
	if len(p.entries) > 0 && snapshot.Seq <= p.lastSeq {
		return false
	}
	p.entries = snapshotEntries(snapshot)
	p.streamText, p.streamThinking = -1, -1
	p.turnActive = snapshot.ActiveTurnId != nil && *snapshot.ActiveTurnId != ""
	p.resetRequestsLocked(snapshot.UiRequests)
	p.lastSeq = snapshot.Seq
	return true
}

func snapshotEntries(snapshot protocol.SessionSnapshot) []entry {
	entries := make([]entry, 0, len(snapshot.Messages)+len(snapshot.Tools)+len(snapshot.UiRequests))
	for _, message := range snapshot.Messages {
		if message.Role != protocol.MessageRoleUser && message.Role != protocol.MessageRoleAssistant {
			// System and turn-status messages are not transcript rows.
			continue
		}
		text, thinking := messageParts(message)
		if message.Role == protocol.MessageRoleAssistant && thinking != "" {
			entries = append(entries, entry{
				kind: entryThinking, text: thinking, at: message.CreatedAt,
			})
		}
		if text == "" {
			continue
		}
		kind := entryAssistant
		if message.Role == protocol.MessageRoleUser {
			kind = entryUser
		}
		entries = append(entries, entry{kind: kind, text: text, at: message.CreatedAt})
	}
	for _, tool := range snapshot.Tools {
		at := tool.StartedAt
		if tool.CompletedAt != nil {
			at = *tool.CompletedAt
		}
		detail := ""
		if tool.Error != nil {
			detail = tool.Error.Message
		}
		entries = append(entries, entry{
			kind:       entryTool,
			toolID:     tool.Id,
			toolName:   tool.Name,
			toolStatus: string(tool.Status),
			detail:     detail,
			at:         at,
		})
	}
	if len(entries) > 200 {
		entries = entries[len(entries)-200:]
	}
	return entries
}
