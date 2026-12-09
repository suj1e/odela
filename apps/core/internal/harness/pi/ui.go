package pi

import (
	"encoding/json"
	"log/slog"
	"regexp"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// outUiResponse is Pi's extension_ui_response union. Exactly one of value,
// confirmed or cancelled is present; Pi never reads a nested value object.
type outUiResponse struct {
	Type      string  `json:"type"`
	Id        string  `json:"id"`
	Value     *string `json:"value,omitempty"`
	Confirmed *bool   `json:"confirmed,omitempty"`
	Cancelled *bool   `json:"cancelled,omitempty"`
}

func (p *Process) sendUIResponse(cmd protocol.CommandUiResponse) error {
	p.mu.Lock()
	request, pending := p.pending[cmd.RequestId]
	if pending {
		delete(p.pending, cmd.RequestId)
		p.stopUITimerLocked(cmd.RequestId)
	}
	p.mu.Unlock()

	// A late or duplicate answer must not be written back to Pi. The first
	// valid answer already removed the pending request.
	if !pending {
		return nil
	}

	answer, response := uiAnswer(cmd)
	resolution := protocol.UiResolutionAnswered
	if cmd.Action == protocol.UiResponseActionCancel || response.Cancelled != nil {
		resolution = protocol.UiResolutionCancelled
		answer = map[string]interface{}{"cancelled": true}
	}
	var payload *map[string]interface{}
	// Free-form input/editor values may contain credentials even though Pi 1.8
	// has no secret flag. Keep them out of the persisted/resolved event.
	if answer != nil && request.Method != protocol.UiMethodInput && request.Method != protocol.UiMethodEditor {
		payload = &answer
	}
	p.emit(protocol.EventUiResolved{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		RequestId:       cmd.RequestId,
		Resolution:      resolution,
		Answer:          payload,
		Type:            protocol.EventTypeUiResolved,
	})
	response.Type = "extension_ui_response"
	response.Id = cmd.RequestId
	return p.write(response)
}

// uiAnswer normalizes the generated UiAnswer union into Pi's wire response and
// the map shape workspace ui.resolved carries. Unknown answers fail closed with
// a cancellation so Pi never blocks on a dialog forever.
func uiAnswer(cmd protocol.CommandUiResponse) (map[string]interface{}, outUiResponse) {
	if cmd.Action == protocol.UiResponseActionCancel {
		return map[string]interface{}{"cancelled": true}, cancelledResponse()
	}
	if cmd.Answer != nil {
		raw, err := cmd.Answer.MarshalJSON()
		if err == nil {
			var fields map[string]interface{}
			if json.Unmarshal(raw, &fields) == nil {
				if answer, response, ok := answerFields(fields); ok {
					return answer, response
				}
			}
		}
	}
	if cmd.Value != nil {
		if answer, response, ok := answerFields(*cmd.Value); ok {
			return answer, response
		}
	}
	return map[string]interface{}{"cancelled": true}, cancelledResponse()
}

func answerFields(fields map[string]interface{}) (map[string]interface{}, outUiResponse, bool) {
	if value, ok := fields["value"].(string); ok {
		return fields, outUiResponse{Value: &value}, true
	}
	if confirmed, ok := fields["confirmed"].(bool); ok {
		return fields, outUiResponse{Confirmed: &confirmed}, true
	}
	if cancelled, ok := fields["cancelled"].(bool); ok && cancelled {
		return map[string]interface{}{"cancelled": true}, cancelledResponse(), true
	}
	return nil, outUiResponse{}, false
}

func cancelledResponse() outUiResponse {
	return outUiResponse{Cancelled: new(true)}
}

var hostAnsi = regexp.MustCompile("\x1b(?:\\[[0-?]*[ -/]*[@-~]|\\][^\x07]*(?:\x07|\\x1b\\\\)|[@-_])")

func stripHostAnsi(value string) string {
	return hostAnsi.ReplaceAllString(value, "")
}

func (p *Process) handleUIRequest(frame *wireFrame) {
	method, ok := uiMethod(frame.Method)
	if !ok {
		if frame.Method == "setWidget" && frame.WidgetKey == asyncSubagentWidget {
			// pi-subagents reports async children as widget lines. Observe
			// them; every other widget/status/notify method is forwarded as a
			// generic host UI event.
			p.handleSubagentWidget(frame)
			return
		}
		if p.handleHostUI(frame) {
			return
		}
		p.rejectUnknownUI(frame)
		return
	}
	p.mu.Lock()
	p.ensureTurnLocked()
	request := protocol.UiRequest{
		Id:        frame.Id,
		SessionId: p.sessionID,
		Method:    method,
		Title:     frame.Title,
		CreatedAt: p.now().UTC(),
	}
	if message := rawString(frame.Message); message != "" {
		request.Message = &message
	}
	if frame.Timeout != nil && *frame.Timeout > 0 {
		request.TimeoutMs = frame.Timeout
	}
	if frame.Placeholder != "" {
		placeholder := frame.Placeholder
		request.Placeholder = &placeholder
	}
	if frame.Prefill != "" {
		prefill := frame.Prefill
		request.DefaultValue = &prefill
	}
	if p.turnID != "" {
		request.TurnId = new(p.turnID)
	}
	kind := protocol.UiKindQuestion
	if method == protocol.UiMethodConfirm {
		kind = protocol.UiKindApproval
	}
	request.Kind = &kind
	if len(frame.Options) > 0 {
		options := make([]protocol.UiOption, 0, len(frame.Options))
		for _, option := range frame.Options {
			options = append(options, protocol.UiOption{Label: option, Value: option})
		}
		request.Options = &options
	}
	// Reusing an id must cancel the old timer before replacing the request.
	p.stopUITimerLocked(request.Id)
	p.pending[request.Id] = request
	p.mu.Unlock()

	p.emit(protocol.EventUiRequested{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Request:         request,
		Type:            protocol.EventTypeUiRequested,
	})
	p.armUITimeout(request)
}

// armUITimeout clears only odela's pending mirror when Pi's declared timeout
// elapses. Pi resolves its own dialog and does not emit a completion event; we
// must not send a response back.
func (p *Process) armUITimeout(request protocol.UiRequest) {
	if request.TimeoutMs == nil || *request.TimeoutMs <= 0 {
		return
	}
	timer := time.AfterFunc(time.Duration(*request.TimeoutMs)*time.Millisecond, func() {
		p.mu.Lock()
		_, pending := p.pending[request.Id]
		if pending {
			delete(p.pending, request.Id)
			delete(p.pendingTimers, request.Id)
		}
		p.mu.Unlock()
		if !pending {
			return
		}
		p.emit(protocol.EventUiResolved{
			ProtocolVersion: protocol.V1,
			SessionId:       p.sessionID,
			RequestId:       request.Id,
			Resolution:      protocol.UiResolutionTimeout,
			Type:            protocol.EventTypeUiResolved,
		})
	})
	p.mu.Lock()
	if _, pending := p.pending[request.Id]; pending {
		p.pendingTimers[request.Id] = timer
	} else {
		timer.Stop()
	}
	p.mu.Unlock()
}

func (p *Process) handleHostUI(frame *wireFrame) bool {
	event := protocol.EventUiHost{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Type:            protocol.EventTypeUiHost,
	}
	switch frame.Method {
	case "notify":
		message := stripHostAnsi(rawString(frame.Message))
		if message == "" {
			return true
		}
		event.Method = protocol.UiHostNotify
		event.Message = &message
		level := protocol.UiHostInfo
		switch frame.NotifyType {
		case "warning":
			level = protocol.UiHostWarning
		case "error":
			level = protocol.UiHostError
		}
		event.Level = &level
	case "setStatus":
		if frame.StatusKey == "" {
			return true
		}
		key := frame.StatusKey
		event.Method = protocol.UiHostSetStatus
		event.StatusKey = &key
		if frame.StatusText != nil {
			text := stripHostAnsi(*frame.StatusText)
			event.StatusText = &text
		}
	case "setWidget":
		if frame.WidgetKey == "" {
			return true
		}
		key := frame.WidgetKey
		event.Method = protocol.UiHostSetWidget
		event.WidgetKey = &key
		if frame.WidgetLines != nil {
			lines := make([]string, len(frame.WidgetLines))
			for index, line := range frame.WidgetLines {
				lines[index] = stripHostAnsi(line)
			}
			event.WidgetLines = &lines
		}
		placement := protocol.EventUiHostWidgetPlacementUiHostAboveEditor
		if frame.WidgetPlacement == "belowEditor" {
			placement = protocol.EventUiHostWidgetPlacementUiHostBelowEditor
		}
		event.WidgetPlacement = &placement
	case "setTitle":
		title := stripHostAnsi(frame.Title)
		event.Method = protocol.UiHostSetTitle
		event.Title = &title
	case "set_editor_text":
		text := stripHostAnsi(frame.Text)
		event.Method = protocol.UiHostSetEditorText
		event.Text = &text
	default:
		return false
	}
	p.emit(event)
	return true
}

// rejectUnknownUI keeps a Pi version that adds a new blocking UI method from
// hanging until its timeout. Fire-and-forget methods tolerate a stray
// cancelled response; future dialog methods resolve immediately.
func (p *Process) rejectUnknownUI(frame *wireFrame) {
	slog.Warn("pi: unknown extension UI method", "method", frame.Method, "id", frame.Id)
	if frame.Id == "" {
		return
	}
	_ = p.write(outUiResponse{
		Type:      "extension_ui_response",
		Id:        frame.Id,
		Cancelled: new(true),
	})
}

func uiMethod(method string) (protocol.UiRequestMethod, bool) {
	switch protocol.UiRequestMethod(method) {
	case protocol.UiMethodSelect, protocol.UiMethodConfirm, protocol.UiMethodInput,
		protocol.UiMethodEditor:
		return protocol.UiRequestMethod(method), true
	default:
		return "", false
	}
}
