package chat

import (
	"strings"
	"time"

	"github.com/egoist/mygo/ui/editor"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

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
			p.workingAt = time.Now()
			p.composerFlash = composerFlashNone
			p.composerFlashAt = time.Time{}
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
			p.commandsLoaded = true
			p.slashIndex = 0
		}
	case string(protocol.EventTypeCommandOutput):
		if e, err := ev.AsEventCommandOutput(); err == nil {
			p.lastSeq = e.Seq
			p.appendCommandOutput(e)
		}
	case string(protocol.EventTypeCommandCompleted):
		e, err := ev.AsEventCommandCompleted()
		if err != nil {
			return
		}
		p.lastSeq = e.Seq
		if p.commandRequest == e.RequestId || (!p.turnActive && p.commandRequest == "") {
			p.turnActive = false
			p.abortSent = false
			p.commandRequest = ""
		}
		if e.Status == protocol.CommandCompletionStatusError ||
			e.Status == protocol.CommandCompletionStatusCancelled {
			text := ""
			if e.Message != nil {
				text = strings.TrimSpace(*e.Message)
			}
			if text == "" {
				if e.Status == protocol.CommandCompletionStatusError {
					text = i18n.T("命令执行失败", "Command failed")
				} else {
					text = i18n.T("命令已取消", "Command cancelled")
				}
			}
			p.flashComposerLocked(composerFlashError)
			p.addEntry(entry{kind: entryError, text: text, requestID: e.RequestId, at: time.Now()})
		}
	case string(protocol.EventTypeBtwRecord):
		if e, err := ev.AsEventBtwRecord(); err == nil {
			p.lastSeq = e.Seq
			p.upsertBtwLocked(e.Record)
		}
	case string(protocol.EventTypeBtwDelta):
		if e, err := ev.AsEventBtwDelta(); err == nil {
			p.lastSeq = e.Seq
			p.applyBtwDeltaLocked(e)
		}
	case string(protocol.EventTypeGoalUpdated):
		if e, err := ev.AsEventGoalUpdated(); err == nil {
			p.lastSeq = e.Seq
			p.applyGoalUpdatedLocked(e)
		}
	case string(protocol.EventTypeQueueUpdated):
		e, err := ev.AsEventQueueUpdated()
		if err != nil {
			return
		}
		p.lastSeq = e.Seq
		p.queueSteering = append([]string(nil), e.Steering...)
		p.queueFollowUp = append([]string(nil), e.FollowUp...)
	case string(protocol.EventTypeSessionUpdated):
		e, err := ev.AsEventSessionUpdated()
		if err != nil {
			return
		}
		p.lastSeq = e.Seq
		if e.Title != nil && strings.TrimSpace(*e.Title) != "" {
			p.title = strings.TrimSpace(*e.Title)
		}
		if e.Model != nil && strings.TrimSpace(*e.Model) != "" {
			p.meta.Model = strings.TrimSpace(*e.Model)
		}
		if e.ThinkingLevel != nil && strings.TrimSpace(*e.ThinkingLevel) != "" {
			p.meta.Thinking = strings.TrimSpace(*e.ThinkingLevel)
			p.modelLevel = p.meta.Thinking
			if len(p.modelThinking) > 0 {
				p.modelThinkingIndex = float64(indexOfLevel(p.modelThinking, p.meta.Thinking))
			}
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
			switch e.Status {
			case protocol.TurnStatusCompleted:
				p.flashComposerLocked(composerFlashDone)
			case protocol.TurnStatusFailed:
				p.flashComposerLocked(composerFlashError)
			default:
				p.composerFlash = composerFlashNone
				p.composerFlashAt = time.Time{}
			}
			if e.Status == protocol.TurnStatusFailed && e.Error != nil {
				p.addEntry(entry{kind: entryError, text: e.Error.Message, at: time.Now()})
			}
		}
	case string(protocol.EventTypeError):
		if e, err := ev.AsEventError(); err == nil {
			p.lastSeq = e.Seq
			p.flashComposerLocked(composerFlashError)
			p.addEntry(entry{kind: entryError, text: e.Error.Message, at: time.Now()})
		}
	}
	// Follow once for this event, not on every painted frame: a wheel notch
	// must be able to leave the bottom while streaming continues.
	if p.follow {
		p.scrollEnd = true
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

// appendCommandOutput extends the trailing command card for the same request,
// so several chunks read as one block instead of stacked cards.
func (p *Pane) appendCommandOutput(e protocol.EventCommandOutput) {
	if strings.TrimSpace(e.Text) == "" {
		return
	}
	id := ""
	if e.RequestId != nil {
		id = *e.RequestId
	}
	for i := len(p.entries) - 1; i >= 0; i-- {
		if p.entries[i].kind != entryCommandOutput {
			break
		}
		if id != "" && p.entries[i].requestID != id {
			continue
		}
		existing := p.entries[i].text
		if existing != "" && !strings.HasSuffix(existing, "\n") && !strings.HasPrefix(e.Text, "\n") {
			existing += "\n"
		}
		p.entries[i].text = existing + e.Text
		return
	}
	p.addEntry(entry{kind: entryCommandOutput, text: e.Text, requestID: id, at: time.Now()})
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
	intent := ""
	if tool.Intent != nil {
		intent = strings.TrimSpace(*tool.Intent)
	}
	duration := time.Duration(0)
	if tool.CompletedAt != nil && !tool.StartedAt.IsZero() {
		duration = tool.CompletedAt.Sub(tool.StartedAt)
	}
	for i := len(p.entries) - 1; i >= 0; i-- {
		if p.entries[i].kind == entryTool && p.entries[i].toolID == tool.Id {
			p.entries[i].toolName = tool.Name
			p.entries[i].toolStatus = string(tool.Status)
			p.entries[i].toolIntent = intent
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
		toolIntent:  intent,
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
