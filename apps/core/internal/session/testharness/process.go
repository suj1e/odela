package testharness

import (
	"context"
	"encoding/json"
	"fmt"
	"sync"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

const commandBuffer = 16

type process struct {
	input harness.SpawnInput
	now   func() time.Time

	out    chan protocol.Event
	cmds   chan protocol.Command
	done   chan struct{}
	cancel context.CancelFunc
	ctx    context.Context

	closeOnce sync.Once

	// Owned by the run goroutine.
	messages   []protocol.Message
	turns      int
	pendingUI  string
	activeTurn string
}

func newProcess(input harness.SpawnInput, messages []protocol.Message, now func() time.Time) harness.Process {
	ctx, cancel := context.WithCancel(context.WithoutCancel(context.Background()))
	p := &process{
		input:    input,
		now:      now,
		out:      make(chan protocol.Event, 64),
		cmds:     make(chan protocol.Command, commandBuffer),
		done:     make(chan struct{}),
		cancel:   cancel,
		ctx:      ctx,
		messages: append([]protocol.Message(nil), messages...),
	}
	go p.run()
	return p
}

func (p *process) Events() <-chan protocol.Event { return p.out }

func (p *process) Send(ctx context.Context, cmd protocol.Command) error {
	select {
	case p.cmds <- cmd:
		return nil
	case <-p.ctx.Done():
		return fmt.Errorf("test harness: process closed")
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (p *process) Close(ctx context.Context) error {
	p.closeOnce.Do(p.cancel)
	select {
	case <-p.done:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (p *process) run() {
	defer close(p.out)
	defer close(p.done)
	for {
		select {
		case <-p.ctx.Done():
			return
		case cmd, ok := <-p.cmds:
			if !ok {
				return
			}
			p.dispatch(cmd)
		}
	}
}

func (p *process) dispatch(cmd protocol.Command) {
	disc, err := cmd.Discriminator()
	if err != nil {
		return
	}
	switch disc {
	case string(protocol.CommandTypePrompt):
		prompt, err := cmd.AsCommandPrompt()
		if err != nil {
			return
		}
		p.runTurn(prompt.Text)
	case string(protocol.CommandTypeAbort):
		if p.activeTurn != "" {
			p.finishTurn(protocol.TurnStatusAborted, protocol.SettleReasonAborted)
		}
	default:
		// model.set, thinking.set and stale ui.response are accepted no-ops.
	}
}

// runTurn scripts one full turn: streaming text, an authoritative message, a
// tool lifecycle and a UI request that must be answered before the turn
// settles.
func (p *process) runTurn(text string) {
	p.turns++
	turnID := fmt.Sprintf("turn-%d", p.turns)
	messageID := fmt.Sprintf("msg-%d", len(p.messages)+1)
	p.activeTurn = turnID
	turnRef := turnID

	if !p.send(protocol.EventTurnStarted{
		ProtocolVersion: protocol.V1,
		SessionId:       p.input.SessionID,
		TurnId:          turnID,
		StartedAt:       p.now().UTC(),
		Type:            protocol.EventTypeTurnStarted,
	}) {
		return
	}
	for _, delta := range []string{"Hello", " world"} {
		if !p.send(protocol.EventMessageDelta{
			ProtocolVersion: protocol.V1,
			SessionId:       p.input.SessionID,
			TurnId:          turnID,
			MessageId:       messageID,
			Part:            protocol.MessageDeltaPartText,
			Delta:           delta,
			Type:            protocol.EventTypeMessageDelta,
		}) {
			return
		}
	}

	body := "Hello world"
	message := protocol.Message{
		Id:        messageID,
		SessionId: p.input.SessionID,
		Role:      protocol.MessageRoleAssistant,
		TurnId:    &turnRef,
		CreatedAt: p.now().UTC(),
		Parts: []protocol.MessagePart{{
			Id:   messageID + "-part-1",
			Type: protocol.MessagePartTypeText,
			Text: &body,
		}},
	}
	if !p.send(protocol.EventMessageCompleted{
		ProtocolVersion: protocol.V1,
		SessionId:       p.input.SessionID,
		Message:         message,
		Type:            protocol.EventTypeMessageCompleted,
	}) {
		return
	}
	p.messages = append(p.messages, message)
	p.persist()

	toolID := fmt.Sprintf("tool-%d", p.turns)
	if !p.sendTool(string(protocol.EventTypeToolStarted), toolID, turnRef, protocol.ToolStatusRunning, nil, false) {
		return
	}
	if !p.sendTool(string(protocol.EventTypeToolUpdated), toolID, turnRef, protocol.ToolStatusRunning, map[string]interface{}{"preview": "README.md"}, false) {
		return
	}
	if !p.sendTool(string(protocol.EventTypeToolCompleted), toolID, turnRef, protocol.ToolStatusCompleted, map[string]interface{}{"content": "# odela"}, true) {
		return
	}

	requestID := fmt.Sprintf("ui-%d", p.turns)
	request := protocol.UiRequest{
		Id:        requestID,
		SessionId: p.input.SessionID,
		TurnId:    &turnRef,
		Method:    protocol.UiMethodSelect,
		Title:     "Pick a target",
		Message:   new("Which file should the test harness inspect?"),
		CreatedAt: p.now().UTC(),
		TimeoutMs: new(60000),
		Options: &[]protocol.UiOption{
			{Label: "README", Value: "readme"},
			{Label: "Docs", Value: "docs"},
		},
	}
	if !p.send(protocol.EventUiRequested{
		ProtocolVersion: protocol.V1,
		SessionId:       p.input.SessionID,
		Request:         request,
		Type:            protocol.EventTypeUiRequested,
	}) {
		return
	}
	p.pendingUI = requestID

	for {
		select {
		case <-p.ctx.Done():
			return
		case cmd := <-p.cmds:
			p.handleWhileWaiting(cmd, requestID, turnRef)
			if p.pendingUI == "" {
				goto settled
			}
		}
	}

settled:
	p.finishTurn(protocol.TurnStatusCompleted, protocol.SettleReasonIdle)
}

func (p *process) handleWhileWaiting(cmd protocol.Command, requestID, turnID string) {
	disc, err := cmd.Discriminator()
	if err != nil {
		return
	}
	switch disc {
	case string(protocol.CommandTypeAbort):
		p.resolveUI(requestID, protocol.UiResolutionCancelled, nil)
		p.finishTurn(protocol.TurnStatusAborted, protocol.SettleReasonAborted)
	case string(protocol.CommandTypeUiResponse):
		response, err := cmd.AsCommandUiResponse()
		if err != nil || response.RequestId != requestID {
			return
		}
		if response.Action == protocol.UiResponseActionCancel {
			p.resolveUI(requestID, protocol.UiResolutionCancelled, nil)
			return
		}
		p.resolveUI(requestID, protocol.UiResolutionAnswered, response.Value)
	case string(protocol.CommandTypePrompt):
		// A prompt while a dialog is open is ignored; core serializes turns.
	}
}

func (p *process) resolveUI(requestID string, resolution protocol.EventUiResolvedResolution, answer *map[string]interface{}) {
	p.pendingUI = ""
	p.send(protocol.EventUiResolved{
		ProtocolVersion: protocol.V1,
		SessionId:       p.input.SessionID,
		RequestId:       requestID,
		Resolution:      resolution,
		Answer:          answer,
		Type:            protocol.EventTypeUiResolved,
	})
}

func (p *process) finishTurn(status protocol.EventTurnSettledStatus, reason protocol.EventSessionSettledReason) {
	turnID := p.activeTurn
	p.activeTurn = ""
	if turnID != "" {
		p.send(protocol.EventTurnSettled{
			ProtocolVersion: protocol.V1,
			SessionId:       p.input.SessionID,
			TurnId:          turnID,
			Status:          status,
			Type:            protocol.EventTypeTurnSettled,
		})
	}
	p.send(protocol.EventSessionSettled{
		ProtocolVersion: protocol.V1,
		SessionId:       p.input.SessionID,
		Reason:          reason,
		Type:            protocol.EventTypeSessionSettled,
	})
	p.persist()
}

func (p *process) sendTool(typ string, toolID, turnID string, status protocol.ToolStatus, result map[string]interface{}, completed bool) bool {
	tool := protocol.Tool{
		Id:        toolID,
		SessionId: p.input.SessionID,
		Name:      "read_file",
		Status:    status,
		TurnId:    &turnID,
		StartedAt: p.now().UTC(),
		Input:     &map[string]interface{}{"path": "README.md"},
		Result:    &result,
	}
	if completed {
		at := p.now().UTC()
		tool.CompletedAt = &at
	}
	var event any
	switch typ {
	case string(protocol.EventTypeToolStarted):
		event = protocol.EventToolStarted{ProtocolVersion: protocol.V1, SessionId: p.input.SessionID, Tool: tool, Type: protocol.EventTypeToolStarted}
	case string(protocol.EventTypeToolUpdated):
		event = protocol.EventToolUpdated{ProtocolVersion: protocol.V1, SessionId: p.input.SessionID, Tool: tool, Type: protocol.EventTypeToolUpdated}
	default:
		event = protocol.EventToolCompleted{ProtocolVersion: protocol.V1, SessionId: p.input.SessionID, Tool: tool, Type: protocol.EventTypeToolCompleted}
	}
	return p.send(event)
}

func (p *process) persist() {
	_ = writeNative(p.input.SessionFile, p.input.SessionID, p.messages)
}

// send marshals a workspace event variant into the generated union.
func (p *process) send(v any) bool {
	payload, err := json.Marshal(v)
	if err != nil {
		return false
	}
	var event protocol.Event
	if err := event.UnmarshalJSON(payload); err != nil {
		return false
	}
	select {
	case p.out <- event:
		return true
	case <-p.ctx.Done():
		return false
	}
}
