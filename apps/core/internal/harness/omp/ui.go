package omp

import (
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// handleUIRequest maps OMP extension dialogs to workspace UI requests. The
// `cancel` method closes an existing request and is not a new dialog; every
// other unsupported environment method (setWidget, notify, ...) is filtered.
func (p *Process) handleUIRequest(frame *wireFrame) {
	if frame.Method == "ask" {
		p.emitAskRequest(frame)
		return
	}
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
	if method == protocol.UiMethodConfirm {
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

// SetAskDialog opts this host in to the extension ask dialog. Off is OMP's
// default; until enabled those calls use select and editor instead. An older
// OMP answers with a failed response, which surfaces as a workspace error so
// the host can keep using select/editor.
func (p *Process) SetAskDialog(enabled bool) error {
	return p.write(outSetAskDialog{
		Type: "set_ask_dialog", Id: "ask-dialog-" + newRunID(), Enabled: enabled,
	})
}

// emitAskRequest maps one OMP ask request, which carries every question of a
// single extension ui.askDialog call, to a workspace ask request. Invalid
// frames are cancelled so OMP never waits on a card that cannot be answered.
func (p *Process) emitAskRequest(frame *wireFrame) {
	if len(frame.Questions) == 0 {
		p.cancelUIDialog(frame.Id)
		return
	}
	questions := make([]protocol.UiQuestion, 0, len(frame.Questions))
	for _, raw := range frame.Questions {
		if raw.Id == "" || raw.Question == "" || len(raw.Options) == 0 {
			p.cancelUIDialog(frame.Id)
			return
		}
		options := make([]protocol.UiOption, 0, len(raw.Options))
		for _, option := range raw.Options {
			if option.Label == "" {
				p.cancelUIDialog(frame.Id)
				return
			}
			mapped := protocol.UiOption{Label: option.Label, Value: option.Label}
			if option.Description != "" {
				description := option.Description
				mapped.Description = &description
			}
			if option.Preview != "" {
				preview := option.Preview
				mapped.Preview = &preview
			}
			options = append(options, mapped)
		}
		question := protocol.UiQuestion{
			Id: raw.Id, Question: raw.Question, Options: options,
		}
		if raw.Header != "" {
			header := raw.Header
			question.Header = &header
		}
		if raw.Multi {
			multiple := true
			question.Multiple = &multiple
		}
		if raw.Recommended != nil && *raw.Recommended >= 0 && *raw.Recommended < len(options) {
			recommended := *raw.Recommended
			question.Recommended = &recommended
		}
		questions = append(questions, question)
	}

	p.mu.Lock()
	turnID := p.turnID
	p.mu.Unlock()
	title := frame.Title
	if title == "" {
		title = "Questions"
	}
	kind := protocol.UiKindQuestion
	required := false
	request := protocol.UiRequest{
		Id:        frame.Id,
		SessionId: p.sessionID,
		Method:    protocol.UiMethodAsk,
		Kind:      &kind,
		Required:  &required,
		Title:     title,
		Questions: &questions,
		CreatedAt: time.Now().UTC(),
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
