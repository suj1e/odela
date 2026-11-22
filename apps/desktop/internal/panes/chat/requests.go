package chat

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// resetRequestsLocked replaces the pending cards from an authoritative
// snapshot. The caller holds p.mu.
func (p *Pane) resetRequestsLocked(requests []protocol.UiRequest) {
	p.pending = append([]protocol.UiRequest(nil), requests...)
	p.uiDraft = make(map[string]*string)
	p.uiSent = make(map[string]bool)
	p.uiPicked = make(map[string]map[string]bool)
	p.uiFormText = make(map[string]map[string]*string)
	p.uiFormCheck = make(map[string]*bool)
	p.uiFormError = make(map[string]string)
	for _, req := range p.pending {
		p.ensureRequestLocked(req)
	}
}

func (p *Pane) upsertRequestLocked(req protocol.UiRequest) {
	for i := range p.pending {
		if p.pending[i].Id == req.Id {
			p.pending[i] = req
			p.ensureRequestLocked(req)
			return
		}
	}
	p.pending = append(p.pending, req)
	p.ensureRequestLocked(req)
}

func (p *Pane) ensureRequestLocked(req protocol.UiRequest) {
	if p.uiDraft == nil {
		p.uiDraft = make(map[string]*string)
	}
	if p.uiSent == nil {
		p.uiSent = make(map[string]bool)
	}
	if p.uiPicked == nil {
		p.uiPicked = make(map[string]map[string]bool)
	}
	if _, ok := p.uiDraft[req.Id]; !ok {
		value := ""
		if req.DefaultValue != nil {
			value = *req.DefaultValue
		}
		p.uiDraft[req.Id] = &value
	}
	if _, ok := p.uiPicked[req.Id]; !ok {
		p.uiPicked[req.Id] = make(map[string]bool)
	}
	p.ensureFormLocked(req)
}

// removeRequestLocked drops a pending card and reports its title for the
// resolution line.
func (p *Pane) removeRequestLocked(id string) string {
	title := ""
	for i := range p.pending {
		if p.pending[i].Id != id {
			continue
		}
		title = p.pending[i].Title
		p.pending = append(p.pending[:i], p.pending[i+1:]...)
		break
	}
	delete(p.uiDraft, id)
	delete(p.uiSent, id)
	delete(p.uiPicked, id)
	delete(p.uiFormText, id)
	delete(p.uiFormError, id)
	for key := range p.uiFormCheck {
		if strings.HasPrefix(key, id+"\x00") {
			delete(p.uiFormCheck, key)
		}
	}
	return title
}

func (p *Pane) draftFor(id string) *string {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.uiDraft == nil {
		p.uiDraft = make(map[string]*string)
	}
	value, ok := p.uiDraft[id]
	if !ok || value == nil {
		empty := ""
		p.uiDraft[id] = &empty
		return &empty
	}
	return value
}

func (p *Pane) pickedFor(id string) map[string]bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.uiPicked == nil {
		p.uiPicked = make(map[string]map[string]bool)
	}
	picked, ok := p.uiPicked[id]
	if !ok {
		picked = make(map[string]bool)
		p.uiPicked[id] = picked
	}
	return picked
}

func (p *Pane) requestSent(id string) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.uiSent[id]
}

// requestCard draws one pending harness request at the end of the transcript.
func (p *Pane) requestCard(c *ui.Context, req protocol.UiRequest) {
	sent := p.requestSent(req.Id)
	kind := i18n.L("需要回答")
	if req.Kind != nil && *req.Kind == protocol.UiKindApproval {
		kind = i18n.L("需要批准")
	}
	ui.Column(c).FillWidth().Padding(10, 12).Radius(10).Gap(8).
		Background(colRaised).Border(1, colBorderStrong).Children(func() {
		ui.Row(c).FillWidth().Gap(8).AlignItems(ui.Center).Children(func() {
			ui.Text(c, kind).FontSize(9.5).Bold().TextColor(colPrime)
			ui.Text(c, req.Title).FontSize(12.5).Bold().TextColor(colText).Grow(1)
			if !sent {
				if ui.Button(c, i18n.L("取消")).FontSize(10).Label("Cancel request").Clicked() {
					p.answerCancel(req)
				}
			}
		})
		if req.Message != nil && *req.Message != "" {
			ui.Text(c, *req.Message).FontSize(11.5).TextColor(colSecondary).FillWidth()
		}
		if sent {
			ui.Text(c, i18n.L("已提交，等待 core…")).FontSize(10.5).TextColor(colTertiary)
			return
		}
		p.requestControls(c, req)
	})
}

func (p *Pane) requestControls(c *ui.Context, req protocol.UiRequest) {
	switch req.Method {
	case protocol.UiMethodConfirm:
		ui.Row(c).FillWidth().Gap(6).Children(func() {
			if ui.Button(c, i18n.L("允许")).FontSize(11).Clicked() {
				p.answerConfirm(req, true)
			}
			if ui.Button(c, i18n.L("拒绝")).FontSize(11).Clicked() {
				p.answerConfirm(req, false)
			}
		})
	case protocol.UiMethodSelect:
		p.optionControls(c, req, req.Multiple != nil && *req.Multiple)
	case protocol.UiMethodForm:
		p.formControls(c, req)
	case protocol.UiMethodInput, protocol.UiMethodEditor, protocol.UiMethodAsk:
		if req.Options != nil && len(*req.Options) > 0 {
			p.optionControls(c, req, req.Multiple != nil && *req.Multiple)
			return
		}
		p.inputControls(c, req)
	default:
		p.inputControls(c, req)
	}
}

func (p *Pane) optionControls(c *ui.Context, req protocol.UiRequest, multiple bool) {
	if req.Options == nil || len(*req.Options) == 0 {
		p.inputControls(c, req)
		return
	}
	options := *req.Options
	picked := p.pickedFor(req.Id)
	ui.Column(c).FillWidth().Gap(4).Children(func() {
		for _, opt := range options {
			opt := opt
			label := opt.Label
			if multiple && picked[opt.Value] {
				label = "• " + label
			}
			if ui.Button(c, label).FontSize(11).FillWidth().Clicked() {
				if multiple {
					picked[opt.Value] = !picked[opt.Value]
					c.Invalidate()
					return
				}
				value := opt.Value
				if value == "" {
					value = opt.Label
				}
				p.answerValue(req, value)
			}
		}
		if multiple {
			if ui.Button(c, i18n.L("提交")).FontSize(11).FillWidth().Clicked() {
				var values []string
				for _, opt := range options {
					if picked[opt.Value] {
						value := opt.Value
						if value == "" {
							value = opt.Label
						}
						values = append(values, value)
					}
				}
				p.answerAnswers(req, map[string]string{req.Id: strings.Join(values, ",")})
			}
		}
	})
}

func (p *Pane) inputControls(c *ui.Context, req protocol.UiRequest) {
	draft := p.draftFor(req.Id)
	if req.Method == protocol.UiMethodEditor {
		field := ui.TextArea(c, draft).Height(58).FillWidth().FontSize(12)
		if req.Secret != nil && *req.Secret {
			field.Password()
		}
	} else {
		field := ui.TextInput(c, draft).FillWidth().FontSize(12)
		if req.Secret != nil && *req.Secret {
			field.Password()
		}
	}
	ui.Row(c).FillWidth().Gap(6).Children(func() {
		if ui.Button(c, i18n.L("提交")).FontSize(11).Clicked() {
			p.answerValue(req, *draft)
		}
	})
}

func (p *Pane) answerValue(req protocol.UiRequest, value string) {
	var answer protocol.UiAnswer
	if err := answer.FromUiAnswer0(protocol.UiAnswer0{Value: value}); err != nil {
		return
	}
	p.sendResponse(req, protocol.UiResponseActionSubmit, &answer)
}

func (p *Pane) answerAnswers(req protocol.UiRequest, answers map[string]string) {
	var answer protocol.UiAnswer
	if err := answer.FromUiAnswer2(protocol.UiAnswer2{Answers: answers}); err != nil {
		return
	}
	p.sendResponse(req, protocol.UiResponseActionSubmit, &answer)
}

func (p *Pane) answerConfirm(req protocol.UiRequest, confirmed bool) {
	var answer protocol.UiAnswer
	if err := answer.FromUiAnswer1(protocol.UiAnswer1{Confirmed: confirmed}); err != nil {
		return
	}
	p.sendResponse(req, protocol.UiResponseActionSubmit, &answer)
}

func (p *Pane) answerCancel(req protocol.UiRequest) {
	var answer protocol.UiAnswer
	if err := answer.FromUiAnswer3(protocol.UiAnswer3{Cancelled: true}); err != nil {
		return
	}
	p.sendResponse(req, protocol.UiResponseActionCancel, &answer)
}

// sendResponse sends a method-specific answer exactly once per pending card.
// The card stays until core's ui.resolved arrives.
func (p *Pane) sendResponse(req protocol.UiRequest, action protocol.CommandUiResponseAction, answer *protocol.UiAnswer) {
	p.mu.Lock()
	if p.uiSent[req.Id] {
		p.mu.Unlock()
		return
	}
	if p.uiSent == nil {
		p.uiSent = make(map[string]bool)
	}
	p.uiSent[req.Id] = true
	sessionID := req.SessionId
	if sessionID == "" {
		sessionID = p.sessionID
	}
	p.nextCommand++
	id := fmt.Sprintf("ui-response-%d", p.nextCommand)
	client := p.client
	p.mu.Unlock()

	var err error
	if client == nil {
		err = fmt.Errorf("%s", i18n.L("core 未连接"))
	} else {
		command := protocol.CommandUiResponse{
			Action:          action,
			Answer:          answer,
			Id:              id,
			ProtocolVersion: protocol.V1,
			RequestId:       req.Id,
			SessionId:       sessionID,
			Type:            protocol.CommandTypeUiResponse,
		}
		var cmd protocol.Command
		err = cmd.FromCommandUiResponse(command)
		if err == nil {
			ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			err = client.Send(ctx, cmd)
			cancel()
		}
	}
	if err != nil {
		p.mu.Lock()
		delete(p.uiSent, req.Id)
		p.addEntry(entry{kind: entryError, text: fmt.Sprintf("%s%v", i18n.L("回答失败："), err), at: time.Now()})
		p.mu.Unlock()
	}
	p.requestFrame()
}

// abort stops the active turn once. The next turn.started re-arms the control.
func (p *Pane) abort() {
	p.mu.Lock()
	if p.abortSent || !p.turnActive || p.client == nil {
		p.mu.Unlock()
		return
	}
	p.abortSent = true
	sessionID := p.sessionID
	p.nextCommand++
	id := fmt.Sprintf("abort-%d", p.nextCommand)
	client := p.client
	p.mu.Unlock()

	command := protocol.CommandAbort{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeAbort,
	}
	var cmd protocol.Command
	err := cmd.FromCommandAbort(command)
	if err == nil {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		err = client.Send(ctx, cmd)
		cancel()
	}
	if err != nil {
		p.mu.Lock()
		p.abortSent = false
		p.addEntry(entry{kind: entryError, text: fmt.Sprintf("%s%v", i18n.L("中止失败："), err), at: time.Now()})
		p.mu.Unlock()
	}
	p.requestFrame()
}

func resolutionLine(title string, resolution protocol.EventUiResolvedResolution, answer *map[string]interface{}) string {
	label := i18n.L("已回答")
	switch resolution {
	case protocol.UiResolutionCancelled:
		label = i18n.L("已取消")
	case protocol.UiResolutionTimeout:
		label = i18n.L("已超时")
	case protocol.UiResolutionDefault:
		label = i18n.L("已使用默认值")
	}
	if answer != nil {
		if confirmed, ok := (*answer)["confirmed"].(bool); ok {
			if confirmed {
				label = i18n.L("已允许")
			} else {
				label = i18n.L("已拒绝")
			}
		}
	}
	if title == "" {
		return label
	}
	return label + " · " + title
}
