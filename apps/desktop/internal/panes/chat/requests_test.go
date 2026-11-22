package chat

import (
	"context"
	"sync"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// captureClient records commands and has no event stream.
type captureClient struct {
	mu       sync.Mutex
	commands []protocol.Command
}

func (c *captureClient) Send(_ context.Context, cmd protocol.Command) error {
	c.mu.Lock()
	c.commands = append(c.commands, cmd)
	c.mu.Unlock()
	return nil
}
func (c *captureClient) Events() <-chan protocol.Event { return nil }
func (c *captureClient) Snapshot(context.Context) (protocol.EventSessionSnapshot, error) {
	return protocol.EventSessionSnapshot{}, nil
}
func (c *captureClient) Reconnect(context.Context) error { return nil }
func (c *captureClient) Status() client.CoreStatus {
	return client.CoreStatus{State: client.StateConnected}
}
func (c *captureClient) count() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return len(c.commands)
}
func (c *captureClient) last(t *testing.T) protocol.Command {
	t.Helper()
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.commands) == 0 {
		t.Fatal("no command captured")
	}
	return c.commands[len(c.commands)-1]
}

func selectRequest() protocol.UiRequest {
	kind := protocol.UiKindApproval
	options := []protocol.UiOption{
		{Label: "允许", Value: "allow"},
		{Label: "拒绝", Value: "deny"},
	}
	return protocol.UiRequest{
		Id: "ui-1", SessionId: "session-1", Method: protocol.UiMethodSelect,
		Kind: &kind, Title: "允许执行 bash？", Options: &options,
	}
}

func showRequest(t *testing.T, p *Pane, req protocol.UiRequest) *ui.Tester {
	t.Helper()
	applyTest(p, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventUiRequested(protocol.EventUiRequested{
			Seq: 1, SessionId: req.SessionId, Request: req, Type: protocol.EventTypeUiRequested,
		})
	}))
	tt := ui.NewTester(p.View, 800, 700)
	if !tt.HasText(req.Title) {
		t.Fatalf("texts %q missing request card", tt.Texts())
	}
	return tt
}

func responseAt(t *testing.T, cmd protocol.Command) protocol.CommandUiResponse {
	t.Helper()
	resp, err := cmd.AsCommandUiResponse()
	if err != nil {
		t.Fatalf("not a ui.response: %v", err)
	}
	return resp
}

func TestSelectAnswerShapeAndResolution(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	req := selectRequest()
	tt := showRequest(t, pane, req)

	if err := tt.Click("允许"); err != nil {
		t.Fatalf("click option: %v", err)
	}
	resp := responseAt(t, core.last(t))
	if resp.Action != protocol.UiResponseActionSubmit || resp.RequestId != "ui-1" || resp.SessionId != "session-1" {
		t.Fatalf("response = %+v", resp)
	}
	if resp.Answer == nil {
		t.Fatal("answer is nil")
	}
	answer, err := resp.Answer.AsUiAnswer0()
	if err != nil || answer.Value != "allow" {
		t.Fatalf("answer = %+v, %v", answer, err)
	}

	// A second click must not send another response.
	pane.answerValue(req, "allow")
	if got := core.count(); got != 1 {
		t.Fatalf("commands = %d, want 1", got)
	}
	if len(pane.pending) != 1 {
		t.Fatalf("pending removed before ui.resolved: %+v", pane.pending)
	}

	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		confirmed := true
		answer := map[string]interface{}{"confirmed": confirmed}
		return e.FromEventUiResolved(protocol.EventUiResolved{
			Seq: 2, SessionId: "session-1", RequestId: "ui-1",
			Resolution: protocol.UiResolutionAnswered, Answer: &answer,
			Type: protocol.EventTypeUiResolved,
		})
	}))
	tt.Frame()
	if len(pane.pending) != 0 {
		t.Fatalf("pending after resolve = %+v", pane.pending)
	}
	if tt.HasText("需要批准") {
		t.Fatalf("resolved card still drawn: %q", tt.Texts())
	}
	if !tt.HasText("已允许") {
		t.Fatalf("texts %q missing resolution line", tt.Texts())
	}
}

func TestConfirmAnswerShape(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	req := selectRequest()
	req.Method = protocol.UiMethodConfirm
	req.Options = nil
	showRequest(t, pane, req)

	pane.answerConfirm(req, true)
	resp := responseAt(t, core.last(t))
	answer, err := resp.Answer.AsUiAnswer1()
	if err != nil || !answer.Confirmed {
		t.Fatalf("answer = %+v, %v", answer, err)
	}

	pane.answerConfirm(req, false)
	if got := core.count(); got != 1 {
		t.Fatalf("confirm sent twice: %d", got)
	}
}

func TestInputAnswerShape(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	req := selectRequest()
	req.Method = protocol.UiMethodInput
	req.Options = nil
	req.Title = "输入名称"
	tt := showRequest(t, pane, req)

	*draftForTest(pane, req.Id) = "hello"
	if err := tt.Click("提交"); err != nil {
		t.Fatalf("click submit: %v", err)
	}
	resp := responseAt(t, core.last(t))
	answer, err := resp.Answer.AsUiAnswer0()
	if err != nil || answer.Value != "hello" {
		t.Fatalf("answer = %+v, %v", answer, err)
	}
}

func draftForTest(p *Pane, id string) *string { return p.draftFor(id) }

func TestCancelAnswerShape(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	req := selectRequest()
	tt := showRequest(t, pane, req)

	if err := tt.Click("取消"); err != nil {
		t.Fatalf("click cancel: %v", err)
	}
	resp := responseAt(t, core.last(t))
	if resp.Action != protocol.UiResponseActionCancel {
		t.Fatalf("action = %q, want cancel", resp.Action)
	}
	answer, err := resp.Answer.AsUiAnswer3()
	if err != nil || !answer.Cancelled {
		t.Fatalf("answer = %+v, %v", answer, err)
	}
}

func TestMultipleAnswersShape(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	req := selectRequest()
	multiple := true
	req.Multiple = &multiple
	showRequest(t, pane, req)
	pane.answerAnswers(req, map[string]string{req.Id: "allow,deny"})
	resp := responseAt(t, core.last(t))
	answer, err := resp.Answer.AsUiAnswer2()
	if err != nil || answer.Answers[req.Id] != "allow,deny" {
		t.Fatalf("answer = %+v, %v", answer, err)
	}
}

func TestSeedShowsPendingRequest(t *testing.T) {
	pane := New(&captureClient{}, "session-1")
	defer pane.Close()
	req := selectRequest()
	pane.Seed(protocol.SessionSnapshot{Seq: 3, UiRequests: []protocol.UiRequest{req}})
	tt := ui.NewTester(pane.View, 800, 700)
	if !tt.HasText(req.Title) {
		t.Fatalf("texts %q missing seeded request", tt.Texts())
	}
	if len(pane.pending) != 1 {
		t.Fatalf("pending = %+v", pane.pending)
	}
}

func TestAbortControlSendsOnceAndReturnsToSend(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventTurnStarted(protocol.EventTurnStarted{
			Seq: 1, SessionId: "session-1", TurnId: "t1", Type: protocol.EventTypeTurnStarted,
		})
	}))
	tt := ui.NewTester(pane.View, 800, 700)
	if !tt.HasText("停止") {
		t.Fatalf("texts %q missing stop control", tt.Texts())
	}
	if err := tt.Click("停止"); err != nil {
		t.Fatalf("click stop: %v", err)
	}
	resp, err := core.last(t).AsCommandAbort()
	if err != nil {
		t.Fatalf("not an abort: %v", err)
	}
	if resp.SessionId != "session-1" {
		t.Fatalf("abort session = %q", resp.SessionId)
	}
	pane.abort()
	if got := core.count(); got != 1 {
		t.Fatalf("abort sent %d times, want 1", got)
	}

	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventTurnSettled(protocol.EventTurnSettled{
			Seq: 2, SessionId: "session-1", TurnId: "t1",
			Status: protocol.TurnStatusAborted, Type: protocol.EventTypeTurnSettled,
		})
	}))
	tt.Frame()
	if tt.HasText("停止") {
		t.Fatalf("stop control stayed after settle: %q", tt.Texts())
	}
	if !tt.HasText("发送") {
		t.Fatalf("texts %q missing send after settle", tt.Texts())
	}
}

func TestAutoApproveSelectsAllow(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	pane.SetAutoApprove(true)
	req := selectRequest()
	ev := testEvent(t, func(e *protocol.Event) error {
		return e.FromEventUiRequested(protocol.EventUiRequested{
			Seq: 1, SessionId: "session-1", Type: protocol.EventTypeUiRequested, Request: req,
		})
	})
	pane.dispatchAutoApprove(ev)
	resp := responseAt(t, core.last(t))
	if resp.Action != protocol.UiResponseActionSubmit {
		t.Fatalf("action = %q", resp.Action)
	}
	if resp.Answer == nil {
		t.Fatal("answer is nil")
	}
	answer, err := resp.Answer.AsUiAnswer0()
	if err != nil || answer.Value != "allow" {
		t.Fatalf("answer = %+v, %v", answer, err)
	}
}

func boolPtr(v bool) *bool { return &v }

func formRequest() protocol.UiRequest {
	fields := []protocol.UiFormField{
		{Name: "city", Label: "City", Type: protocol.UiFormFieldTypeText, Required: boolPtr(true)},
		{Name: "tags", Label: "Tags", Type: protocol.UiFormFieldTypeCheckbox, Multiple: boolPtr(true), Options: &[]protocol.UiFormOption{
			{Value: "a", Label: "A"},
			{Value: "b", Label: "B", Checked: boolPtr(true)},
		}},
		{Name: "token", Type: protocol.UiFormFieldTypeHidden, Value: strPtr("hidden-value")},
	}
	return protocol.UiRequest{
		Id: "form-1", SessionId: "session-1", Method: protocol.UiMethodForm,
		Title: "Where?", Fields: &fields,
	}
}

func strPtr(v string) *string { return &v }

func TestFormAnswerShape(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	req := formRequest()
	tt := showRequest(t, pane, req)

	*pane.formText(req.Id, "city") = "Beijing"
	*pane.formCheck(req.Id, "tags", "a") = true
	if err := tt.Click("提交"); err != nil {
		t.Fatalf("submit form: %v", err)
	}
	resp := responseAt(t, core.last(t))
	answer, err := resp.Answer.AsUiAnswer4()
	if err != nil {
		t.Fatalf("answer type: %v", err)
	}
	if answer.Data["city"] != "Beijing" || answer.Data["token"] != "hidden-value" {
		t.Fatalf("form data = %#v", answer.Data)
	}
	values, ok := answer.Data["tags"].([]interface{})
	if !ok || len(values) != 2 || values[0] != "a" || values[1] != "b" {
		t.Fatalf("checkbox values = %#v", answer.Data["tags"])
	}
}

func TestFormRequiredFieldBlocksSubmit(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	req := formRequest()
	tt := showRequest(t, pane, req)
	if err := tt.Click("提交"); err != nil {
		t.Fatalf("submit empty form: %v", err)
	}
	if got := core.count(); got != 0 {
		t.Fatalf("commands = %d, want 0", got)
	}
	tt.Frame()
	if !tt.HasText("请填写：City") {
		t.Fatalf("texts %q missing required error", tt.Texts())
	}
}

func TestFormSelectAndRadioData(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	fields := []protocol.UiFormField{
		{Name: "unit", Label: "Unit", Type: protocol.UiFormFieldTypeSelect, Options: &[]protocol.UiFormOption{
			{Value: "c", Label: "Celsius", Checked: boolPtr(true)},
			{Value: "f", Label: "Fahrenheit"},
		}},
		{Name: "kind", Label: "Kind", Type: protocol.UiFormFieldTypeRadio, Options: &[]protocol.UiFormOption{
			{Value: "now", Label: "Now", Checked: boolPtr(true)},
			{Value: "week", Label: "Week"},
		}},
	}
	req := protocol.UiRequest{Id: "form-2", SessionId: "session-1", Method: protocol.UiMethodForm, Title: "Options", Fields: &fields}
	tt := showRequest(t, pane, req)
	*pane.formText(req.Id, "unit") = "Fahrenheit"
	*pane.formText(req.Id, "kind") = "week"
	if err := tt.Click("提交"); err != nil {
		t.Fatalf("submit form: %v", err)
	}
	answer, err := responseAt(t, core.last(t)).Answer.AsUiAnswer4()
	if err != nil {
		t.Fatal(err)
	}
	if answer.Data["unit"] != "f" || answer.Data["kind"] != "week" {
		t.Fatalf("form data = %#v", answer.Data)
	}
}
