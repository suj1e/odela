package chat

import (
	"encoding/json"
	"strings"
	"time"

	"github.com/egoist/mygo/ui/editor"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func (p *Pane) consume() {
	defer close(p.done)
	if p.client == nil {
		return
	}
	events := p.client.Events()
	// Apply already queued events before the first frame, as the fake client
	// queues its first turn before the window exists.
	for {
		select {
		case ev, ok := <-events:
			if !ok {
				return
			}
			if !p.eventForSession(ev) {
				continue
			}
			p.mu.Lock()
			p.apply(ev)
			p.mu.Unlock()
			p.dispatchAutoApprove(ev)
			p.dispatchAlert(ev)
			p.dispatchStatus(ev)
			p.dispatchActivity(ev)
		default:
			goto running
		}
	}
running:
	for {
		select {
		case <-p.stop:
			return
		case ev, ok := <-events:
			if !ok {
				return
			}
			if !p.eventForSession(ev) {
				continue
			}
			p.mu.Lock()
			p.apply(ev)
			p.mu.Unlock()
			p.dispatchAutoApprove(ev)
			p.dispatchAlert(ev)
			p.dispatchStatus(ev)
			p.dispatchActivity(ev)
			p.requestFrame()
		}
	}
}

// dispatchAlert maps settled turns and approval requests to notification
// intent. It runs after apply, so it never holds the transcript lock.
func (p *Pane) dispatchAlert(ev protocol.Event) {
	p.mu.Lock()
	fn := p.alert
	p.mu.Unlock()
	if fn == nil {
		return
	}
	kind, err := ev.Discriminator()
	if err != nil {
		return
	}
	switch kind {
	case string(protocol.EventTypeTurnSettled):
		settled, err := ev.AsEventTurnSettled()
		if err != nil {
			return
		}
		switch settled.Status {
		case protocol.TurnStatusFailed:
			fn(Alert{Kind: AlertBackgroundFailure, Detail: errorDetail(settled.Error)})
		case protocol.TurnStatusCompleted:
			fn(Alert{Kind: AlertTurnComplete})
		}
	case string(protocol.EventTypeCommandsUpdated):
		if v, err := ev.AsEventCommandsUpdated(); err == nil {
			p.commands = append([]protocol.SlashCommand(nil), v.Commands...)
			p.slashIndex = 0
		}
	case string(protocol.EventTypeSubagentUpdated):
		if v, err := ev.AsEventSubagentUpdated(); err == nil {
			p.subagents[v.Subagent.Id] = v.Subagent
		}
	case string(protocol.EventTypeUiRequested):
		if p.autoApproveEnabled() {
			return
		}
		requested, err := ev.AsEventUiRequested()
		if err != nil {
			return
		}
		fn(Alert{Kind: AlertApprovalNeeded, Detail: requested.Request.Title})
	case string(protocol.EventTypeError):
		event, err := ev.AsEventError()
		if err != nil {
			return
		}
		fn(Alert{Kind: AlertBackgroundFailure, Detail: event.Error.Message})
	}
}

func errorDetail(err *protocol.Error) string {
	if err == nil {
		return ""
	}
	return err.Message
}

// eventForSession drops events from another space's session. An event without
// a session id (a transport notice) is kept.
func (p *Pane) eventForSession(ev protocol.Event) bool {
	data, err := ev.MarshalJSON()
	if err != nil {
		return true
	}
	var frame struct {
		SessionID string `json:"sessionId"`
	}
	if err := json.Unmarshal(data, &frame); err != nil {
		return true
	}
	p.mu.Lock()
	current := p.sessionID
	p.mu.Unlock()
	return frame.SessionID == "" || current == "" || frame.SessionID == current
}

func (p *Pane) requestFrame() {
	p.mu.Lock()
	fn := p.invalidate
	p.mu.Unlock()
	if fn != nil {
		fn()
	}
}

// apply mutates the transcript. The caller holds p.mu.
func (p *Pane) apply(ev protocol.Event) {
	kind, err := ev.Discriminator()
	if err != nil {
		return
	}
	switch kind {
	case string(protocol.EventTypeTurnStarted):
		if e, err := ev.AsEventTurnStarted(); err == nil {
			p.lastSeq = e.Seq
			p.turnActive = true
			p.abortSent = false
		}
	case string(protocol.EventTypeMessageDelta):
		e, err := ev.AsEventMessageDelta()
		if err != nil {
			return
		}
		p.lastSeq = e.Seq
		if e.Part == protocol.MessageDeltaPartThinking {
			p.streamEntry(entryThinking, &p.streamThinking).text += e.Delta
		} else {
			p.streamEntry(entryAssistant, &p.streamText).text += e.Delta
		}
	case string(protocol.EventTypeMessageCompleted):
		e, err := ev.AsEventMessageCompleted()
		if err != nil {
			return
		}
		p.lastSeq = e.Seq
		text, thinking := messageParts(e.Message)
		switch e.Message.Role {
		case protocol.MessageRoleUser:
			if text != "" {
				p.addEntry(entry{kind: entryUser, text: text, at: e.Message.CreatedAt})
			}
		case protocol.MessageRoleAssistant:
			// The completed message is authoritative: replace the streamed
			// blocks in place rather than appending a second copy.
			p.finishStream(&p.streamThinking, entryThinking, thinking, e.Message.CreatedAt)
			p.finishStream(&p.streamText, entryAssistant, text, e.Message.CreatedAt)
			p.streamThinking, p.streamText = -1, -1
		}
	case string(protocol.EventTypeToolStarted):
		if e, err := ev.AsEventToolStarted(); err == nil {
			p.lastSeq = e.Seq
			p.applyTool(e.Tool)
		}
	case string(protocol.EventTypeToolUpdated):
		if e, err := ev.AsEventToolUpdated(); err == nil {
			p.lastSeq = e.Seq
			p.applyTool(e.Tool)
		}
	case string(protocol.EventTypeToolCompleted):
		if e, err := ev.AsEventToolCompleted(); err == nil {
			p.lastSeq = e.Seq
			p.applyTool(e.Tool)
		}
	case string(protocol.EventTypeCommandsUpdated):
		if v, err := ev.AsEventCommandsUpdated(); err == nil {
			p.commands = append([]protocol.SlashCommand(nil), v.Commands...)
			p.slashIndex = 0
		}
	case string(protocol.EventTypeSubagentUpdated):
		if v, err := ev.AsEventSubagentUpdated(); err == nil {
			p.subagents[v.Subagent.Id] = v.Subagent
		}
	case string(protocol.EventTypeUiRequested):
		if e, err := ev.AsEventUiRequested(); err == nil {
			p.lastSeq = e.Seq
			p.upsertRequestLocked(e.Request)
		}
	case string(protocol.EventTypeUiResolved):
		if e, err := ev.AsEventUiResolved(); err == nil {
			p.lastSeq = e.Seq
			title := p.removeRequestLocked(e.RequestId)
			p.addEntry(entry{
				kind: entryResolved,
				text: resolutionLine(title, e.Resolution, e.Answer),
				at:   time.Now(),
			})
		}
	case string(protocol.EventTypeTurnSettled):
		if e, err := ev.AsEventTurnSettled(); err == nil {
			p.lastSeq = e.Seq
			p.turnActive = false
			p.abortSent = false
			if e.Status == protocol.TurnStatusFailed && e.Error != nil {
				p.addEntry(entry{kind: entryError, text: e.Error.Message, at: time.Now()})
			}
		}
	case string(protocol.EventTypeError):
		if e, err := ev.AsEventError(); err == nil {
			p.lastSeq = e.Seq
			p.addEntry(entry{kind: entryError, text: e.Error.Message, at: time.Now()})
		}
	}
}

// streamEntry returns the block a delta grows, creating it the first time.
// toggleEntry flips one expandable row. The index is the one the view
// rendered; bounds are checked because a concurrent trim may have moved it.
func (p *Pane) toggleEntry(index int, kind entryKind) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if index < 0 || index >= len(p.entries) || p.entries[index].kind != kind {
		return
	}
	p.entries[index].expanded = !p.entries[index].expanded
}

func (p *Pane) toggleThinking(index int) { p.toggleEntry(index, entryThinking) }
func (p *Pane) toggleTool(index int)     { p.toggleEntry(index, entryTool) }

// toggleFold hides or reveals a tool card's body without losing its expanded
// detail state.
func (p *Pane) toggleFold(index int) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if index < 0 || index >= len(p.entries) || p.entries[index].kind != entryTool {
		return
	}
	p.entries[index].folded = !p.entries[index].folded
}

func (p *Pane) streamEntry(kind entryKind, idx *int) *entry {
	if *idx < 0 || *idx >= len(p.entries) || p.entries[*idx].kind != kind {
		entry := entry{kind: kind, at: time.Now()}
		if kind == entryThinking {
			// Keep the live reasoning visible while the turn runs.
			entry.expanded = true
		}
		p.addEntry(entry)
		*idx = len(p.entries) - 1
	}
	return &p.entries[*idx]
}

// finishStream replaces a streamed block with the completed message's text.
func (p *Pane) finishStream(idx *int, kind entryKind, text string, at time.Time) {
	if *idx >= 0 && *idx < len(p.entries) {
		if strings.TrimSpace(text) == "" {
			p.entries[*idx].text = ""
			return
		}
		expanded := p.entries[*idx].expanded
		duration := time.Duration(0)
		if !p.entries[*idx].at.IsZero() && at.After(p.entries[*idx].at) {
			duration = at.Sub(p.entries[*idx].at)
		}
		p.entries[*idx] = entry{kind: kind, text: text, at: at, expanded: expanded, duration: duration}
		return
	}
	if strings.TrimSpace(text) != "" {
		p.addEntry(entry{kind: kind, text: text, at: at})
	}
}

// applyTool creates or updates one compact tool row, never a "开始" line.
func (p *Pane) applyTool(tool protocol.Tool) {
	if tool.Name == "todo" && tool.Result != nil {
		if phases := todoPhases(*tool.Result); len(phases) > 0 {
			p.todos = phases
		}
	}
	if tool.Result != nil {
		if images := toolImages(*tool.Result); len(images) > 0 {
			p.toolImages[tool.Id] = images
		}
	}
	if tool.Name == "edit" || tool.Name == "ast_edit" {
		oldText, newText, path, writable := editSnapshot(tool)
		if oldText == "" && newText == "" {
			oldText, newText, _ = toolFilePatch(derefObject(tool.Input))
		}
		if oldText != "" || newText != "" {
			p.toolDiffs[tool.Id] = &editor.DiffState{
				Old: editor.NewBuffer(oldText), New: editor.NewBuffer(newText),
				Layout: editor.DiffUnified, ContextLines: 2, HunkActions: writable,
			}
			p.diffPath[tool.Id] = path
			p.diffWrite[tool.Id] = writable
			if p.diffOpen[tool.Id] == nil {
				p.diffOpen[tool.Id] = new(bool)
			}
		}
	}
	at := tool.StartedAt
	if tool.CompletedAt != nil {
		at = *tool.CompletedAt
	}
	detail := ""
	if tool.Error != nil {
		detail = tool.Error.Message
	}
	duration := time.Duration(0)
	if tool.CompletedAt != nil && !tool.StartedAt.IsZero() {
		duration = tool.CompletedAt.Sub(tool.StartedAt)
	}
	for i := len(p.entries) - 1; i >= 0; i-- {
		if p.entries[i].kind == entryTool && p.entries[i].toolID == tool.Id {
			p.entries[i].toolName = tool.Name
			p.entries[i].toolStatus = string(tool.Status)
			p.entries[i].toolInput = derefObject(tool.Input)
			p.entries[i].toolResult = derefObject(tool.Result)
			p.entries[i].toolPartial = derefObject(tool.PartialResult)
			p.entries[i].detail = detail
			p.entries[i].at = at
			p.entries[i].duration = duration
			return
		}
	}
	p.addEntry(entry{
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
	})
}

// addEntry appends one row and keeps the transcript bounded. It adjusts the
// streaming indices when the oldest rows are dropped.
func (p *Pane) addEntry(e entry) {
	// Empty rows stay in the list while streaming and are skipped when
	// drawn; trimming an empty row would invalidate the caller's index.
	p.entries = append(p.entries, e)
	if len(p.entries) <= 200 {
		return
	}
	drop := len(p.entries) - 200
	p.entries = append([]entry(nil), p.entries[drop:]...)
	if p.streamText >= 0 {
		p.streamText -= drop
	}
	if p.streamThinking >= 0 {
		p.streamThinking -= drop
	}
}

func messageParts(m protocol.Message) (text, thinking string) {
	var texts, thoughts []string
	for _, part := range m.Parts {
		if part.Text == nil {
			continue
		}
		switch part.Type {
		case protocol.MessagePartTypeText:
			texts = append(texts, *part.Text)
		case protocol.MessagePartTypeThinking:
			thoughts = append(thoughts, *part.Text)
		}
	}
	return strings.Join(texts, "\n"), strings.Join(thoughts, "\n")
}

func derefObject(value *map[string]interface{}) map[string]interface{} {
	if value == nil {
		return nil
	}
	return *value
}

// dispatchStatus maps turn and UI-request events to the sidebar's live state.
func (p *Pane) dispatchStatus(ev protocol.Event) {
	kind, err := ev.Discriminator()
	if err != nil {
		return
	}
	switch kind {
	case string(protocol.EventTypeTurnStarted):
		p.notifyStatus(StatusWorking)
	case string(protocol.EventTypeCommandsUpdated):
		if v, err := ev.AsEventCommandsUpdated(); err == nil {
			p.commands = append([]protocol.SlashCommand(nil), v.Commands...)
			p.slashIndex = 0
		}
	case string(protocol.EventTypeSubagentUpdated):
		if v, err := ev.AsEventSubagentUpdated(); err == nil {
			p.subagents[v.Subagent.Id] = v.Subagent
		}
	case string(protocol.EventTypeUiRequested):
		p.notifyStatus(StatusBlocked)
	case string(protocol.EventTypeUiResolved):
		p.notifyStatus(StatusWorking)
	case string(protocol.EventTypeTurnSettled):
		settled, err := ev.AsEventTurnSettled()
		if err != nil {
			return
		}
		switch settled.Status {
		case protocol.TurnStatusCompleted:
			p.notifyStatus(StatusDone)
		case protocol.TurnStatusFailed:
			p.notifyStatus(StatusBlocked)
		default:
			p.notifyStatus(StatusIdle)
		}
	}
}

// dispatchAutoApprove answers approval requests when the setting is on.
// Questions and non-approval dialogs still require the user.
func (p *Pane) dispatchAutoApprove(ev protocol.Event) {
	if !p.autoApproveEnabled() {
		return
	}
	kind, err := ev.Discriminator()
	if err != nil || kind != string(protocol.EventTypeUiRequested) {
		return
	}
	requested, err := ev.AsEventUiRequested()
	if err != nil {
		return
	}
	p.autoApproveRequest(requested.Request)
}

func (p *Pane) autoApproveRequest(req protocol.UiRequest) {
	if !p.autoApproveEnabled() || req.Kind == nil || *req.Kind != protocol.UiKindApproval {
		return
	}
	switch req.Method {
	case protocol.UiMethodConfirm:
		p.answerConfirm(req, true)
	case protocol.UiMethodSelect:
		if req.Options == nil {
			return
		}
		for _, option := range *req.Options {
			label := strings.ToLower(option.Label + " " + option.Value)
			if strings.Contains(label, "approve") || strings.Contains(label, "allow") ||
				strings.Contains(label, "yes") || strings.Contains(label, "允许") ||
				strings.Contains(label, "批准") {
				var answer protocol.UiAnswer
				if err := answer.FromUiAnswer0(protocol.UiAnswer0{Value: option.Value}); err != nil {
					return
				}
				p.sendResponse(req, protocol.UiResponseActionSubmit, &answer)
				return
			}
		}
	}
}
