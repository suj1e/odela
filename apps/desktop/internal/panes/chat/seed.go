package chat

import (
	"sort"
	"strings"
	"time"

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
	if snapshot.Session.Title != nil && strings.TrimSpace(*snapshot.Session.Title) != "" {
		p.title = strings.TrimSpace(*snapshot.Session.Title)
	}
	p.streamText, p.streamThinking = -1, -1
	p.turnActive = snapshot.ActiveTurnId != nil && *snapshot.ActiveTurnId != ""
	p.commandRequest = ""
	p.queueSteering = nil
	p.queueFollowUp = nil
	p.resetRequestsLocked(snapshot.UiRequests)
	p.subagents = make(map[string]protocol.Subagent)
	p.commands = nil
	p.commandsLoaded = false
	p.capabilities = snapshot.Capabilities
	if snapshot.Commands != nil {
		p.commands = append([]protocol.SlashCommand(nil), (*snapshot.Commands)...)
		p.commandsLoaded = true
	}
	if snapshot.Subagents != nil {
		for _, subagent := range *snapshot.Subagents {
			p.subagents[subagent.Id] = subagent
		}
	}
	p.lastSeq = snapshot.Seq
	// First paint and resumed sessions land at the end; a reader who has
	// scrolled up keeps their place.
	if p.follow {
		p.scrollEnd = true
	}
	return true
}

func snapshotEntries(snapshot protocol.SessionSnapshot) []entry {
	type timed struct {
		entry
		at    time.Time
		order int
	}
	timedEntries := make([]timed, 0, len(snapshot.Messages)+len(snapshot.Tools))
	add := func(e entry, at time.Time) {
		timedEntries = append(timedEntries, timed{entry: e, at: at, order: len(timedEntries)})
	}
	for _, message := range snapshot.Messages {
		if message.Role != protocol.MessageRoleUser && message.Role != protocol.MessageRoleAssistant {
			// System and turn-status messages are not transcript rows.
			continue
		}
		text, thinking := messageParts(message)
		if message.Role == protocol.MessageRoleAssistant && thinking != "" {
			add(entry{kind: entryThinking, text: thinking, at: message.CreatedAt}, message.CreatedAt)
		}
		if text == "" {
			continue
		}
		kind := entryAssistant
		if message.Role == protocol.MessageRoleUser {
			kind = entryUser
		}
		add(entry{kind: kind, text: text, at: message.CreatedAt}, message.CreatedAt)
	}
	for _, tool := range snapshot.Tools {
		at := tool.StartedAt
		if at.IsZero() {
			at = time.Now()
		}
		detail := ""
		if tool.Error != nil {
			detail = tool.Error.Message
		}
		duration := time.Duration(0)
		if tool.CompletedAt != nil && !tool.StartedAt.IsZero() {
			duration = tool.CompletedAt.Sub(tool.StartedAt)
		}
		add(entry{
			kind:        entryTool,
			toolID:      tool.Id,
			toolName:    tool.Name,
			toolStatus:  string(tool.Status),
			toolInput:   derefObject(tool.Input),
			toolResult:  derefObject(tool.Result),
			toolPartial: derefObject(tool.PartialResult),
			detail:      detail,
			at:          at,
			duration:    duration,
		}, at)
	}
	sort.SliceStable(timedEntries, func(i, j int) bool {
		if timedEntries[i].at.Equal(timedEntries[j].at) {
			return timedEntries[i].order < timedEntries[j].order
		}
		return timedEntries[i].at.Before(timedEntries[j].at)
	})
	entries := make([]entry, 0, len(timedEntries))
	for _, item := range timedEntries {
		entries = append(entries, item.entry)
	}
	if len(entries) > 200 {
		entries = entries[len(entries)-200:]
	}
	return entries
}
