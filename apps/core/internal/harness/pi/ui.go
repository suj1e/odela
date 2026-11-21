package pi

import (
	"encoding/json"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func (p *Process) sendUIResponse(cmd protocol.CommandUiResponse) error {
	p.mu.Lock()
	_, pending := p.pending[cmd.RequestId]
	delete(p.pending, cmd.RequestId)
	p.mu.Unlock()

	answer, value := uiAnswer(cmd)
	if pending {
		resolution := protocol.UiResolutionAnswered
		if cmd.Action == protocol.UiResponseActionCancel {
			resolution = protocol.UiResolutionCancelled
			answer = map[string]interface{}{"cancelled": true}
			value = map[string]interface{}{"cancelled": true}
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
	return p.write(outUiResponse{Type: "extension_ui_response", Id: cmd.RequestId, Value: value})
}

// uiAnswer normalizes the generated UiAnswer union into Pi's wire value and
// the map shape workspace ui.resolved carries.
func uiAnswer(cmd protocol.CommandUiResponse) (map[string]interface{}, interface{}) {
	if cmd.Action == protocol.UiResponseActionCancel {
		return map[string]interface{}{"cancelled": true}, map[string]interface{}{"cancelled": true}
	}
	if cmd.Answer != nil {
		raw, err := cmd.Answer.MarshalJSON()
		if err == nil {
			var fields map[string]interface{}
			if json.Unmarshal(raw, &fields) == nil {
				switch {
				case fields["value"] != nil:
					return fields, fields["value"]
				case fields["confirmed"] != nil:
					return fields, fields["confirmed"]
				case fields["answers"] != nil:
					return fields, fields["answers"]
				case fields["cancelled"] != nil:
					return fields, fields
				}
			}
		}
	}
	if cmd.Value != nil {
		return *cmd.Value, *cmd.Value
	}
	return nil, nil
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
		// setWidget / notify / setStatus / setTitle / open_url have no M1 event.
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
		protocol.UiMethodEditor, protocol.UiMethodAsk:
		return protocol.UiRequestMethod(method), true
	default:
		return "", false
	}
}
