package daemon_test

import (
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/fakehc"
	"github.com/suj1e/odela/apps/core/internal/model"
)

func TestE2EMessagingAskAnswer(t *testing.T) {
	f := newFixture(t)
	f.start(t)
	rpc := newRPCClient(t, f.socketPath)
	defer rpc.close()
	es := subscribeEvents(t, f.socketPath)

	var send model.SendToBotResult
	rpc.mustResult(t, "messages.sendToBot", map[string]any{"botId": "odela", "text": "hello"}, &send)
	if !send.Delivered || send.Notice != nil {
		t.Fatalf("sendToBot result = %+v", send)
	}
	if send.Message.Role != model.RoleUser || send.Message.Kind != model.KindText || send.Message.Text != "hello" {
		t.Fatalf("sent message = %+v", send.Message)
	}
	ev := es.waitFor(t, 3e9, func(e wireEvent) bool {
		return e.Type == model.EventMessageCreated && e.Message != nil && e.Message.ID == send.Message.ID
	})
	if ev.BotID != "odela" || ev.TS == "" {
		t.Fatalf("message event = %+v", ev)
	}

	tricky := "- task\nsecond line --flag"
	var send2 model.SendToBotResult
	rpc.mustResult(t, "messages.sendToBot", map[string]any{"botId": "odela", "text": tricky}, &send2)
	if !send2.Delivered || send2.Message.Text != tricky {
		t.Fatalf("tricky send result = %+v", send2)
	}

	var user model.MessageResult
	rpc.mustResult(t, "messages.sendToUser", map[string]any{"botId": "odela", "text": "bot reply"}, &user)
	if user.Message.Role != model.RoleBot || user.Message.Kind != model.KindText {
		t.Fatalf("sendToUser message = %+v", user.Message)
	}
	es.waitFor(t, 3e9, func(e wireEvent) bool {
		return e.Type == model.EventMessageCreated && e.Message != nil && e.Message.ID == user.Message.ID
	})

	var ask model.MessageResult
	rpc.mustResult(t, "messages.askUser", map[string]any{
		"botId": "odela", "text": "choose?", "options": []string{"A", "B"},
	}, &ask)
	if ask.Message.Role != model.RoleBot || ask.Message.Kind != model.KindQuestion ||
		ask.Message.Answered == nil || *ask.Message.Answered || len(ask.Message.Options) != 2 {
		t.Fatalf("askUser message = %+v", ask.Message)
	}
	es.waitFor(t, 3e9, func(e wireEvent) bool {
		return e.Type == model.EventMessageCreated && e.Message != nil && e.Message.ID == ask.Message.ID
	})

	var ans model.AnswerResult
	rpc.mustResult(t, "messages.answer", map[string]any{
		"botId": "odela", "messageId": ask.Message.ID, "text": "A",
	}, &ans)
	if !ans.Delivered || ans.Notice != nil || ans.Question.ID != ask.Message.ID ||
		ans.Question.Answered == nil || !*ans.Question.Answered || ans.Message.Text != "A" {
		t.Fatalf("answer result = %+v", ans)
	}
	es.waitFor(t, 3e9, func(e wireEvent) bool {
		return e.Type == model.EventMessageCreated && e.Message != nil &&
			e.Message.ID == ans.Message.ID && e.QuestionID == ask.Message.ID
	})

	st := f.state(t)
	_, term := findTerminalByName(st, "odela")
	if term == nil || len(term.Sent) != 3 || term.Sent[0] != "hello" || term.Sent[1] != tricky || term.Sent[2] != "A" {
		t.Fatalf("fake hc terminal send log = %+v", term)
	}

	rpc.expectError(t, "messages.answer", map[string]any{"botId": "odela", "messageId": ask.Message.ID, "text": "again"}, -32006, model.KindQuestionAnswered)
	rpc.expectError(t, "messages.answer", map[string]any{"botId": "odela", "messageId": send.Message.ID, "text": "x"}, -32005, model.KindNotAQuestion)
	rpc.expectError(t, "messages.answer", map[string]any{"botId": "odela", "messageId": "m_missing", "text": "x"}, -32002, model.KindMessageNotFound)
	rpc.expectError(t, "messages.sendToBot", map[string]any{"botId": "odela", "text": "  "}, -32602, model.KindInvalidParams)
	rpc.expectError(t, "messages.askUser", map[string]any{"botId": "odela", "text": "q", "options": []string{""}}, -32602, model.KindInvalidParams)
	rpc.expectError(t, "messages.sendToBot", map[string]any{"botId": "nope", "text": "hi"}, -32001, model.KindBotNotFound)

	var all model.ListMessagesResult
	rpc.mustResult(t, "messages.list", map[string]any{"botId": "odela"}, &all)
	wantOrder := []string{send.Message.ID, send2.Message.ID, user.Message.ID, ask.Message.ID, ans.Message.ID}
	if len(all.Messages) != len(wantOrder) {
		t.Fatalf("messages count = %d, want %d", len(all.Messages), len(wantOrder))
	}
	for i, id := range wantOrder {
		if all.Messages[i].ID != id {
			t.Fatalf("message[%d].id = %s, want %s", i, all.Messages[i].ID, id)
		}
	}
	if all.Messages[3].Answered == nil || !*all.Messages[3].Answered {
		t.Fatalf("question in list not answered: %+v", all.Messages[3])
	}

	var last2 model.ListMessagesResult
	rpc.mustResult(t, "messages.list", map[string]any{"botId": "odela", "limit": 2}, &last2)
	if len(last2.Messages) != 2 || last2.Messages[0].ID != ask.Message.ID {
		t.Fatalf("limit 2 list = %+v", last2.Messages)
	}
	var after model.ListMessagesResult
	rpc.mustResult(t, "messages.list", map[string]any{"botId": "odela", "after": send.Message.ID}, &after)
	if len(after.Messages) != 4 || after.Messages[0].ID != send2.Message.ID {
		t.Fatalf("after cursor list = %+v", after.Messages)
	}
	unknown := rpc.call(t, "messages.list", map[string]any{"botId": "odela", "after": "m_unknown"})
	if !strings.Contains(string(unknown.Result), `"messages":[]`) {
		t.Fatalf("unknown cursor result = %s", unknown.Result)
	}
	for _, limit := range []int{0, -1, 1001} {
		rpc.expectError(t, "messages.list", map[string]any{"botId": "odela", "limit": limit}, -32602, model.KindInvalidParams)
	}

	var bots model.ListBotsResult
	rpc.mustResult(t, "bots.list", nil, &bots)
	if len(bots.Bots) != 1 || bots.Bots[0].LastMessage == nil || bots.Bots[0].LastMessage.ID != ans.Message.ID {
		t.Fatalf("bots.list last_message = %+v", bots.Bots)
	}
	var _ fakehc.State
}
