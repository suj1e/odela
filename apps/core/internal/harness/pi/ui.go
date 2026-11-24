package pi

import (
	"encoding/json"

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
	_, pending := p.pending[cmd.RequestId]
	delete(p.pending, cmd.RequestId)
	p.mu.Unlock()

	answer, response := uiAnswer(cmd)
	if pending {
		resolution := protocol.UiResolutionAnswered
		if cmd.Action == protocol.UiResponseActionCancel {
			resolution = protocol.UiResolutionCancelled
			answer = map[string]interface{}{"cancelled": true}
		}
		var payload *map[string]interface{}
		if answer != nil {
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
	}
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
	if value, ok := fields["value"].(bool); ok {
		// Legacy clients submit a confirmation through value.
		return fields, outUiResponse{Confirmed: &value}, true
	}
	if cancelled, ok := fields["cancelled"].(bool); ok && cancelled {
		return fields, cancelledResponse(), true
	}
	if _, ok := fields["answers"]; ok {
		// Pi 1.6.0 has no ask/form dialog; answer cannot be encoded.
		return fields, cancelledResponse(), true
	}
	return nil, outUiResponse{}, false
}

func cancelledResponse() outUiResponse {
	return outUiResponse{Cancelled: new(true)}
}

func (p *Process) handleUIRequest(frame *wireFrame) {
	if frame.Method == "cancel" {
		p.mu.Lock()
		request, ok := p.pending[frame.TargetId]
		delete(p.pending, frame.TargetId)
		p.mu.Unlock()
		if ok {
			p.emit(protocol.EventUiResolved{
				ProtocolVersion: protocol.V1,
				SessionId:       p.sessionID,
				RequestId:       request.Id,
				Resolution:      protocol.UiResolutionCancelled,
				Type:            protocol.EventTypeUiResolved,
			})
		}
		return
	}
	method, ok := uiMethod(frame.Method)
	if !ok {
		if frame.Method == "setWidget" && frame.WidgetKey == asyncSubagentWidget {
			// pi-subagents reports async children as widget lines. Observe
			// them; every other widget/status/notify method still has no
			// workspace event.
			p.handleSubagentWidget(frame)
		}
		return
	}
	if frame.Secret {
		// Secret prompts never enter workspace events or logs.
		return
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	p.ensureTurnLocked()
	request := protocol.UiRequest{
		Id:           frame.Id,
		SessionId:    p.sessionID,
		Method:       method,
		Title:        frame.Title,
		CreatedAt:    p.now().UTC(),
		DefaultValue: frame.DefaultValue,
	}
	if message := rawString(frame.Message); message != "" {
		request.Message = &message
	}
	if frame.Timeout != nil && *frame.Timeout > 0 {
		request.TimeoutMs = frame.Timeout
	}
	if request.DefaultValue == nil {
		switch {
		case frame.Placeholder != "":
			placeholder := frame.Placeholder
			request.DefaultValue = &placeholder
		case frame.Prefill != "":
			prefill := frame.Prefill
			request.DefaultValue = &prefill
		}
	}
	if p.turnID != "" {
		request.TurnId = new(p.turnID)
	}
	if frame.Multiple {
		request.Multiple = new(true)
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
	p.pending[request.Id] = request
	p.emit(protocol.EventUiRequested{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Request:         request,
		Type:            protocol.EventTypeUiRequested,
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
