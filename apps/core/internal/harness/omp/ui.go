package omp

import (
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// handleUIRequest maps OMP extension dialogs to workspace UI requests. The
// `cancel` method closes an existing request and is not a new dialog; every
// other unsupported environment method (setWidget, notify, ...) is filtered.
func (p *Process) handleUIRequest(frame *wireFrame) {
	if frame.Method == "form" {
		document, err := parseFormHTML(frame.Html)
		if err != nil {
			p.cancelUIDialog(frame.Id)
			return
		}
		p.emitFormRequest(frame, document)
		return
	}
	if frame.Method == "cancel" {
		p.mu.Lock()
		_, ok := p.pending[frame.TargetId]
		delete(p.pending, frame.TargetId)
		p.mu.Unlock()
		if ok {
			p.emit(protocol.EventUiResolved{
				ProtocolVersion: protocol.V1,
				SessionId:       p.sessionID,
				RequestId:       frame.TargetId,
				Resolution:      protocol.UiResolutionCancelled,
				Type:            protocol.EventTypeUiResolved,
			})
		}
		return
	}
	method, ok := uiMethod(frame.Method)
	if !ok {
		return
	}
	p.mu.Lock()
	turnID := p.turnID
	p.mu.Unlock()

	title := frame.Title
	if title == "" {
		title = frame.Method
	}
	kind := protocol.UiKindQuestion
	required := false
	if method == protocol.UiMethodConfirm || method == protocol.UiMethodSelect {
		kind = protocol.UiKindApproval
		required = true
	}
	request := protocol.UiRequest{
		Id:           frame.Id,
		SessionId:    p.sessionID,
		Method:       method,
		Title:        title,
		Kind:         &kind,
		Required:     &required,
		CreatedAt:    time.Now().UTC(),
		DefaultValue: frame.DefaultValue,
	}
	if frame.Url != "" {
		url := frame.Url
		request.Url = &url
	}
	if turnID != "" {
		request.TurnId = &turnID
	}
	if len(frame.Options) > 0 {
		options := make([]protocol.UiOption, 0, len(frame.Options))
		for _, option := range frame.Options {
			options = append(options, protocol.UiOption{Label: option, Value: option})
		}
		request.Options = &options
	}
	if frame.Secret {
		secret := true
		request.Secret = &secret
	}
	if frame.Multiple {
		multiple := true
		request.Multiple = &multiple
	}
	p.mu.Lock()
	p.pending[request.Id] = request
	p.mu.Unlock()
	p.emit(protocol.EventUiRequested{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Request:         request,
		Type:            protocol.EventTypeUiRequested,
	})
}

func (p *Process) emitFormRequest(frame *wireFrame, document formDocument) {
	p.mu.Lock()
	turnID := p.turnID
	p.mu.Unlock()
	title := frame.Title
	if title == "" {
		title = "Form"
	}
	kind := protocol.UiKindQuestion
	required := false
	request := protocol.UiRequest{
		Id:        frame.Id,
		SessionId: p.sessionID,
		Method:    protocol.UiMethodForm,
		Kind:      &kind,
		Required:  &required,
		Title:     title,
		Message:   &document.message,
		Fields:    &document.fields,
		CreatedAt: time.Now().UTC(),
	}
	if document.message == "" {
		request.Message = nil
	}
	if frame.Timeout > 0 {
		timeout := frame.Timeout
		request.TimeoutMs = &timeout
	}
	if turnID != "" {
		request.TurnId = &turnID
	}
	p.mu.Lock()
	p.pending[request.Id] = request
	p.mu.Unlock()
	p.emit(protocol.EventUiRequested{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Request:         request,
		Type:            protocol.EventTypeUiRequested,
	})
}

func (p *Process) cancelUIDialog(id string) {
	cancelled := true
	_ = p.write(outUiResponse{Type: "extension_ui_response", Id: id, Cancelled: &cancelled})
}

func uiMethod(method string) (protocol.UiRequestMethod, bool) {
	switch method {
	case "select":
		return protocol.UiMethodSelect, true
	case "confirm":
		return protocol.UiMethodConfirm, true
	case "input":
		return protocol.UiMethodInput, true
	case "editor":
		return protocol.UiMethodEditor, true
	case "ask":
		return protocol.UiMethodAsk, true
	case "open_url":
		return protocol.UiMethodOpenUrl, true
	default:
		return "", false
	}
}
