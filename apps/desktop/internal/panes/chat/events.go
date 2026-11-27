package chat

import (
	"encoding/json"
	"strings"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func (p *Pane) consume() {
	defer close(p.done)
	if p.client == nil {
		return
	}
	events := p.client.Events()
	// Drain events already queued before the pane had a window, as the fake
	// client queues its first turn before the window exists. Every applied
	// event requests a frame; invalidate is nil until then, so early requests
	// are no-ops.
	draining := true
	for {
		if draining {
			select {
			case ev, ok := <-events:
				if !ok {
					return
				}
				p.consumeEvent(ev)
			default:
				draining = false
			}
			continue
		}
		select {
		case <-p.stop:
			return
		case ev, ok := <-events:
			if !ok {
				return
			}
			p.consumeEvent(ev)
		}
	}
}

// consumeEvent applies one event and asks for a frame. Both the initial drain
// and the blocking loop share it so a fast client cannot skip invalidation.
func (p *Pane) consumeEvent(ev protocol.Event) {
	if !p.eventForSession(ev) {
		return
	}
	p.mu.Lock()
	p.apply(ev)
	p.mu.Unlock()
	p.dispatchAutoApprove(ev)
	p.dispatchAlert(ev)
	p.dispatchStatus(ev)
	p.dispatchSessionUpdate(ev)
	p.dispatchActivity(ev)
	p.requestFrame()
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

// dispatchStatus maps turn and UI-request events to the sidebar's live state.
func (p *Pane) dispatchStatus(ev protocol.Event) {
	kind, err := ev.Discriminator()
	if err != nil {
		return
	}
	switch kind {
	case string(protocol.EventTypeTurnStarted):
		p.notifyStatus(StatusWorking)
	case string(protocol.EventTypeUiRequested):
		p.notifyStatus(StatusBlocked)
	case string(protocol.EventTypeUiResolved):
		p.notifyStatus(StatusWorking)
	case string(protocol.EventTypeCommandCompleted):
		completed, err := ev.AsEventCommandCompleted()
		if err != nil {
			return
		}
		switch completed.Status {
		case protocol.CommandCompletionStatusCompleted:
			p.notifyStatus(StatusDone)
		case protocol.CommandCompletionStatusError:
			p.notifyStatus(StatusError)
		default:
			p.notifyStatus(StatusIdle)
		}
	case string(protocol.EventTypeTurnSettled):
		settled, err := ev.AsEventTurnSettled()
		if err != nil {
			return
		}
		switch settled.Status {
		case protocol.TurnStatusCompleted:
			p.notifyStatus(StatusDone)
		case protocol.TurnStatusFailed:
			p.notifyStatus(StatusError)
		default:
			p.notifyStatus(StatusIdle)
		}
	}
}

// dispatchSessionUpdate forwards harness metadata changes after apply releases
// the transcript lock.
func (p *Pane) dispatchSessionUpdate(ev protocol.Event) {
	kind, err := ev.Discriminator()
	if err != nil || kind != string(protocol.EventTypeSessionUpdated) {
		return
	}
	updated, err := ev.AsEventSessionUpdated()
	if err != nil {
		return
	}
	update := SessionUpdate{}
	if updated.Title != nil {
		update.Title = strings.TrimSpace(*updated.Title)
	}
	if updated.Model != nil {
		update.Model = strings.TrimSpace(*updated.Model)
	}
	if updated.ThinkingLevel != nil {
		update.Thinking = strings.TrimSpace(*updated.ThinkingLevel)
	}
	if update.Title == "" && update.Model == "" && update.Thinking == "" {
		return
	}
	p.notifySessionUpdate(update)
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
