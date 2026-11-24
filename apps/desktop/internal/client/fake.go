package client

import (
	"context"
	"fmt"
	"sync"
	"sync/atomic"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// FakeSessionID is the session the fake client reports.
const FakeSessionID = "fake-session"

var fakeID atomic.Int64

func nextID() int { return int(fakeID.Add(1)) }

// FakeClient emits one deterministic turn and stays connected. It is the
// desktop's fake until core's real adapter is wired.
type FakeClient struct {
	events chan protocol.Event

	mu        sync.Mutex
	seq       int
	turns     int
	btw       []protocol.BtwRecord
	goal      *protocol.Goal
	tree      []protocol.SessionEntry
	treeLeaf  string
	status    CoreStatus
	observers []func(protocol.Event)

	compactCalls        int
	compactInstructions string
}

// NewFake returns a fake client with its first turn already queued, so the
// chat pane shows content on the first frame.
func NewFake() *FakeClient {
	f := &FakeClient{
		events: make(chan protocol.Event, 256),
		status: CoreStatus{State: StateConnected, Endpoint: "fake://" + FakeSessionID},
	}
	f.seedTree()
	f.emitTurn()
	return f
}

// seedTree starts the fake session tree with the user's opening message.
func (f *FakeClient) seedTree() {
	text := "开始会话"
	now := time.Unix(0, 0).UTC()
	f.mu.Lock()
	defer f.mu.Unlock()
	f.tree = append(f.tree, protocol.SessionEntry{
		Id: "entry-0", Kind: "user", Text: &text, Timestamp: &now,
	})
	f.treeLeaf = "entry-0"
}

// Send accepts a prompt and queues another deterministic turn. Other
// commands are accepted without side effects.
func (f *FakeClient) Send(_ context.Context, cmd protocol.Command) error {
	if _, err := cmd.AsCommandPrompt(); err != nil {
		return nil
	}
	f.emitTurn()
	return nil
}

// Events returns the client's ordered event stream.
func (f *FakeClient) Events() <-chan protocol.Event { return f.events }

// ObserveEvents registers a read-only observer on the fake stream.
func (f *FakeClient) ObserveEvents(fn func(protocol.Event)) {
	if fn == nil {
		return
	}
	f.mu.Lock()
	f.observers = append(f.observers, fn)
	f.mu.Unlock()
}

func (f *FakeClient) notifyObservers(event protocol.Event) {
	f.mu.Lock()
	observers := append([]func(protocol.Event){}, f.observers...)
	f.mu.Unlock()
	for _, observe := range observers {
		observe(event)
	}
}

// Snapshot returns a resumable state for the fake session.
func (f *FakeClient) Snapshot(_ context.Context) (protocol.EventSessionSnapshot, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	text := fakeAnswer
	return protocol.EventSessionSnapshot{
		ProtocolVersion: protocol.V1,
		Seq:             f.seq,
		SessionId:       FakeSessionID,
		Type:            protocol.EventTypeSessionSnapshot,
		Snapshot: protocol.SessionSnapshot{
			Seq: f.seq,
			Session: protocol.Session{
				Id:        FakeSessionID,
				Cwd:       ".",
				HarnessId: protocol.HarnessIdOmp,
				Status:    protocol.SessionStatusIdle,
				CreatedAt: time.Unix(0, 0).UTC(),
			},
			Messages: []protocol.Message{fakeMessage(text)},
			Tools:    []protocol.Tool{},
		},
	}, nil
}

// Reconnect is a no-op: the fake never drops.
func (f *FakeClient) Reconnect(context.Context) error { return nil }

// Status reports the fake as connected.
func (f *FakeClient) Status() CoreStatus {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.status
}

const (
	fakeAnswer        = "你好，我是 odela 的 fake 客户端。这一轮包含流式、工具和一次确认。"
	fakeToolName      = "read"
	fakeUIRequestID   = "ui-1"
	fakeUITitle       = "允许读取工作区文件吗？"
	fakeUIDescription = "fake turn: 演示 ui.requested / ui.resolved"
)

func (f *FakeClient) emitTurn() {
	f.mu.Lock()
	f.turns++
	turnNo := f.turns
	turnText := fakeAnswer
	turnAt := time.Unix(int64(turnNo), 0).UTC()
	entry := protocol.SessionEntry{
		Id: fmt.Sprintf("entry-%d", turnNo), Kind: "assistant",
		Text: &turnText, Timestamp: &turnAt,
	}
	f.tree = append(f.tree, entry)
	f.treeLeaf = entry.Id
	f.mu.Unlock()

	turn := fmt.Sprintf("turn-%d", turnNo)
	messageID := fmt.Sprintf("msg-%d", turnNo)
	now := time.Unix(int64(turnNo), 0).UTC()
	pv := protocol.V1
	sid := FakeSessionID
	started := protocol.EventTurnStarted{
		ProtocolVersion: pv,
		Seq:             f.nextSeq(),
		SessionId:       sid,
		StartedAt:       now,
		TurnId:          turn,
		Type:            protocol.EventTypeTurnStarted,
	}
	f.push(func(e *protocol.Event) error { return e.FromEventTurnStarted(started) })

	half := len(fakeAnswer) / 2
	for _, delta := range []string{fakeAnswer[:half], fakeAnswer[half:]} {
		part := protocol.EventMessageDelta{
			Delta:           delta,
			MessageId:       messageID,
			Part:            protocol.MessageDeltaPartText,
			ProtocolVersion: pv,
			Seq:             f.nextSeq(),
			SessionId:       sid,
			TurnId:          turn,
			Type:            protocol.EventTypeMessageDelta,
		}
		f.push(func(e *protocol.Event) error { return e.FromEventMessageDelta(part) })
	}

	completed := protocol.EventMessageCompleted{
		Message:         fakeMessageFor(messageID, sid, turn, fakeAnswer, now),
		ProtocolVersion: pv,
		Seq:             f.nextSeq(),
		SessionId:       sid,
		Type:            protocol.EventTypeMessageCompleted,
	}
	f.push(func(e *protocol.Event) error { return e.FromEventMessageCompleted(completed) })

	tool := protocol.Tool{
		Id:        "tool-1",
		Name:      fakeToolName,
		SessionId: sid,
		StartedAt: now,
		Status:    protocol.ToolStatusRunning,
		TurnId:    &turn,
	}
	toolStarted := protocol.EventToolStarted{
		ProtocolVersion: pv,
		Seq:             f.nextSeq(),
		SessionId:       sid,
		Tool:            tool,
		Type:            protocol.EventTypeToolStarted,
	}
	f.push(func(e *protocol.Event) error { return e.FromEventToolStarted(toolStarted) })

	tool.Status = protocol.ToolStatusCompleted
	tool.CompletedAt = &now
	toolCompleted := protocol.EventToolCompleted{
		ProtocolVersion: pv,
		Seq:             f.nextSeq(),
		SessionId:       sid,
		Tool:            tool,
		Type:            protocol.EventTypeToolCompleted,
	}
	f.push(func(e *protocol.Event) error { return e.FromEventToolCompleted(toolCompleted) })

	request := protocol.UiRequest{
		CreatedAt: now,
		Id:        fakeUIRequestID,
		Message:   new(fakeUIDescription),
		Method:    protocol.UiMethodConfirm,
		SessionId: sid,
		Title:     fakeUITitle,
		TurnId:    &turn,
	}
	uiRequested := protocol.EventUiRequested{
		ProtocolVersion: pv,
		Request:         request,
		Seq:             f.nextSeq(),
		SessionId:       sid,
		Type:            protocol.EventTypeUiRequested,
	}
	f.push(func(e *protocol.Event) error { return e.FromEventUiRequested(uiRequested) })

	answer := map[string]interface{}{"confirmed": true}
	uiResolved := protocol.EventUiResolved{
		Answer:          &answer,
		ProtocolVersion: pv,
		RequestId:       fakeUIRequestID,
		Resolution:      protocol.UiResolutionAnswered,
		Seq:             f.nextSeq(),
		SessionId:       sid,
		Type:            protocol.EventTypeUiResolved,
	}
	f.push(func(e *protocol.Event) error { return e.FromEventUiResolved(uiResolved) })

	settled := protocol.EventTurnSettled{
		ProtocolVersion: pv,
		Seq:             f.nextSeq(),
		SessionId:       sid,
		Status:          protocol.TurnStatusCompleted,
		TurnId:          turn,
		Type:            protocol.EventTypeTurnSettled,
	}
	f.push(func(e *protocol.Event) error { return e.FromEventTurnSettled(settled) })

}

func (f *FakeClient) nextSeq() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.seq++
	return f.seq
}

func (f *FakeClient) push(build func(*protocol.Event) error) {
	var event protocol.Event
	if err := build(&event); err != nil {
		f.mu.Lock()
		f.status = CoreStatus{State: StateDisconnected, Endpoint: f.status.Endpoint, Err: err.Error()}
		f.mu.Unlock()
		return
	}
	f.notifyObservers(event)
	select {
	case f.events <- event:
	default:
		// A slow consumer must not make Send block the UI thread. The
		// authoritative snapshot repairs the transcript on reconnect.
	}
}

func fakeMessage(text string) protocol.Message {
	return fakeMessageFor("msg-0", FakeSessionID, "turn-0", text, time.Unix(0, 0).UTC())
}

func fakeMessageFor(id, sessionID, turn, text string, at time.Time) protocol.Message {
	return protocol.Message{
		CreatedAt: at,
		Id:        id,
		Parts: []protocol.MessagePart{{
			Id:   id + "-text",
			Text: new(text),
			Type: protocol.MessagePartTypeText,
		}},
		Role:      protocol.MessageRoleAssistant,
		SessionId: sessionID,
		TurnId:    &turn,
	}
}
