package service

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/model"
)

func drainEvents(sub interface{ C() <-chan model.Event }) []model.Event {
	return nil
}

func takeEvents(ch <-chan model.Event) []model.Event {
	out := []model.Event{}
	for {
		select {
		case ev := <-ch:
			out = append(out, ev)
		default:
			return out
		}
	}
}

func TestCreateSuggestUpdateAvatarAndNoHcRestart(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	sug, err := h.svc.SuggestBot(ctx, "")
	if err != nil || !model.ValidAvatar(string(sug.Avatar)) {
		t.Fatalf("suggest = %+v, %v", sug, err)
	}
	_, err = h.svc.CreateBot(ctx, "alpha", "#111111", "blob-9")
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	created, err := h.svc.CreateBot(ctx, "alpha", "#111111", "blob-1")
	if err != nil {
		t.Fatalf("CreateBot: %v", err)
	}
	alpha := created.Bot
	if alpha.Name != "alpha" || alpha.Avatar != "blob-1" || alpha.UnreadCount != 0 || alpha.LastReadMessageID != nil {
		t.Fatalf("created bot = %+v", alpha)
	}
	if _, err := h.store.EnsureReadState(alpha.ID); err != nil {
		t.Fatalf("read.json missing for new bot: %v", err)
	}
	autoAvatar, err := h.svc.CreateBot(ctx, "autoav", "#222222", "")
	if err != nil {
		t.Fatalf("CreateBot auto avatar: %v", err)
	}
	if autoAvatar.Bot.Avatar != string(model.DeriveAvatar(autoAvatar.Bot.ID)) {
		t.Fatalf("auto avatar = %q, want derived for %s", autoAvatar.Bot.Avatar, autoAvatar.Bot.ID)
	}
	beta, err := h.svc.CreateBot(ctx, "beta", "#333333", "blob-2")
	if err != nil {
		t.Fatalf("CreateBot beta: %v", err)
	}
	sub := h.hub.Subscribe()
	defer sub.Close()
	beforeCalls := len(h.fakeState(t).Calls)
	_, err = h.svc.UpdateBot(ctx, alpha.ID, BotUpdate{})
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	badName := "Bad Name"
	_, err = h.svc.UpdateBot(ctx, alpha.ID, BotUpdate{Name: &badName})
	requireAppError(t, err, model.CodeInvalidBotName, model.KindInvalidBotName)
	badColor := "red"
	_, err = h.svc.UpdateBot(ctx, alpha.ID, BotUpdate{Color: &badColor})
	requireAppError(t, err, model.CodeInvalidColor, model.KindInvalidColor)
	badAvatar := "blob-7"
	_, err = h.svc.UpdateBot(ctx, alpha.ID, BotUpdate{Avatar: &badAvatar})
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	conflict := beta.Bot.Name
	_, err = h.svc.UpdateBot(ctx, alpha.ID, BotUpdate{Name: &conflict})
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)

	newName := "gamma"
	newColor := "#AABBCC"
	newAvatar := "blob-3"
	updated, err := h.svc.UpdateBot(ctx, alpha.ID, BotUpdate{Name: &newName, Color: &newColor, Avatar: &newAvatar})
	if err != nil {
		t.Fatalf("UpdateBot: %v", err)
	}
	if updated.Bot.Name != "gamma" || updated.Bot.Color != "#aabbcc" || updated.Bot.Avatar != "blob-3" {
		t.Fatalf("updated bot = %+v", updated.Bot)
	}
	if updated.Bot.ID != alpha.ID || updated.Bot.Workspace != alpha.Workspace ||
		updated.Bot.TerminalRef != alpha.TerminalRef || updated.Bot.Agent != alpha.Agent ||
		updated.Bot.CreatedAt != alpha.CreatedAt {
		t.Fatalf("update mutated immutable fields: before=%+v after=%+v", alpha, updated.Bot)
	}
	if _, err := h.svc.GetBot(ctx, "alpha"); err == nil {
		t.Fatal("old name should no longer resolve")
	}
	viaNew, err := h.svc.GetBot(ctx, "gamma")
	if err != nil || viaNew.Bot.ID != alpha.ID {
		t.Fatalf("new name resolve = %+v, %v", viaNew, err)
	}
	if viaNew.Bot.Avatar != "blob-3" || viaNew.Bot.Color != "#aabbcc" {
		t.Fatalf("persisted update = %+v", viaNew.Bot)
	}
	if afterCalls := len(h.fakeState(t).Calls); afterCalls != beforeCalls {
		t.Fatalf("bots.update called hc: calls %d -> %d", beforeCalls, afterCalls)
	}
	events := takeEvents(sub.C)
	foundUpdated := false
	for _, ev := range events {
		if ev.Type == model.EventBotUpdated && ev.Bot != nil && ev.Bot.ID == alpha.ID && ev.Bot.Name == "gamma" {
			foundUpdated = true
		}
	}
	if !foundUpdated {
		t.Fatalf("missing bot.updated event in %+v", events)
	}
	// Self same-name update is allowed.
	same := "gamma"
	if _, err := h.svc.UpdateBot(ctx, alpha.ID, BotUpdate{Name: &same}); err != nil {
		t.Fatalf("same-name update: %v", err)
	}
}

func TestUnreadCountMarkReadAndEvents(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	meta := h.seedBot(t, model.DefaultBotID, model.DefaultBotName, "")
	sub := h.hub.Subscribe()
	defer sub.Close()

	first, err := h.svc.SendToUser(ctx, "odela", "bot one", nil)
	if err != nil {
		t.Fatalf("SendToUser: %v", err)
	}
	events := takeEvents(sub.C)
	if len(events) != 2 || events[0].Type != model.EventMessageCreated || events[1].Type != model.EventBotUnread {
		t.Fatalf("first bot message events = %+v", events)
	}
	if events[1].UnreadCount != 1 || events[1].LastReadMessageID != nil {
		t.Fatalf("first unread event = %+v", events[1])
	}
	_, err = h.svc.AskUser(ctx, "odela", "choose?", []string{"a", "b"}, nil)
	if err != nil {
		t.Fatalf("AskUser: %v", err)
	}
	events = takeEvents(sub.C)
	if len(events) != 2 || events[0].Type != model.EventMessageCreated || events[1].Type != model.EventBotUnread || events[1].UnreadCount != 2 {
		t.Fatalf("question events = %+v", events)
	}
	// User message + failed hc send system notice do not affect unread.
	if _, err := h.svc.SendToBot(ctx, "odela", "hello", nil); err != nil {
		t.Fatalf("SendToBot: %v", err)
	}
	for _, ev := range takeEvents(sub.C) {
		if ev.Type == model.EventBotUnread {
			t.Fatalf("user/system message emitted bot.unread: %+v", ev)
		}
	}
	view, err := h.svc.GetBot(ctx, "odela")
	if err != nil || view.Bot.UnreadCount != 2 || view.Bot.LastReadMessageID != nil || view.Bot.Avatar != "blob-4" {
		t.Fatalf("bot view = %+v, %v", view.Bot, err)
	}

	upTo := first.Message.ID
	res, err := h.svc.MarkRead(ctx, "odela", &upTo)
	if err != nil || res.BotID != meta.ID || res.UnreadCount != 1 || res.LastReadMessageID == nil || *res.LastReadMessageID != upTo {
		t.Fatalf("markRead first = %+v, %v", res, err)
	}
	events = takeEvents(sub.C)
	if len(events) != 1 || events[0].Type != model.EventBotUnread || events[0].UnreadCount != 1 ||
		events[0].LastReadMessageID == nil || *events[0].LastReadMessageID != upTo {
		t.Fatalf("markRead events = %+v", events)
	}
	// Idempotent / backwards no-op.
	res, err = h.svc.MarkRead(ctx, "odela", &upTo)
	if err != nil || res.UnreadCount != 1 || len(takeEvents(sub.C)) != 0 {
		t.Fatalf("idempotent markRead = %+v, %v", res, err)
	}
	// Omitted upTo marks latest timeline message (the system notice from the failed send) and clears unread.
	listed, err := h.svc.ListMessages(ctx, "odela", "", nil)
	if err != nil || len(listed.Messages) == 0 {
		t.Fatalf("ListMessages: %+v, %v", listed, err)
	}
	latestID := listed.Messages[len(listed.Messages)-1].ID
	res, err = h.svc.MarkRead(ctx, "odela", nil)
	if err != nil || res.UnreadCount != 0 || res.LastReadMessageID == nil || *res.LastReadMessageID != latestID {
		t.Fatalf("markRead latest = %+v, want cursor %s, %v", res, latestID, err)
	}
	events = takeEvents(sub.C)
	if len(events) != 1 || events[0].Type != model.EventBotUnread || events[0].UnreadCount != 0 {
		t.Fatalf("markRead latest events = %+v", events)
	}
	res, err = h.svc.MarkRead(ctx, "odela", nil)
	if err != nil || len(takeEvents(sub.C)) != 0 {
		t.Fatalf("repeated latest markRead = %+v, %v", res, err)
	}
	// New bot message increments unread again.
	if _, err := h.svc.SendToUser(ctx, "odela", "bot two", nil); err != nil {
		t.Fatal(err)
	}
	events = takeEvents(sub.C)
	if len(events) != 2 || events[1].Type != model.EventBotUnread || events[1].UnreadCount != 1 {
		t.Fatalf("second unread events = %+v", events)
	}
	// Error cases.
	empty := "  "
	_, err = h.svc.MarkRead(ctx, "odela", &empty)
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	missing := "m_ffffffffffff"
	_, err = h.svc.MarkRead(ctx, "odela", &missing)
	requireAppError(t, err, model.CodeMessageNotFound, model.KindMessageNotFound)
	_, err = h.svc.MarkRead(ctx, "nope", nil)
	requireAppError(t, err, model.CodeBotNotFound, model.KindBotNotFound)

	// Empty timeline markRead is a no-op with null cursor and 0 unread.
	h.seedBot(t, "b_empty", "empty", "")
	res, err = h.svc.MarkRead(ctx, "empty", nil)
	if err != nil || res.LastReadMessageID != nil || res.UnreadCount != 0 {
		t.Fatalf("empty markRead = %+v, %v", res, err)
	}
}

func TestLegacyBotWithoutReadJSONIsAllRead(t *testing.T) {
	h := newHarness(t)
	h.seedBot(t, "b_legacy", "legacy", "")
	old := model.Message{ID: "m_000000000010", TS: "2026-01-01T00:00:00.000Z", Role: model.RoleBot, Kind: model.KindText, Text: "old"}
	if err := h.store.AppendMessage("b_legacy", old); err != nil {
		t.Fatal(err)
	}
	// Ensure EnsureReadState lazily initialized by buildView treats legacy history as read.
	view, err := h.svc.GetBot(context.Background(), "legacy")
	if err != nil {
		t.Fatalf("GetBot legacy: %v", err)
	}
	if view.Bot.UnreadCount != 0 || view.Bot.LastReadMessageID == nil || *view.Bot.LastReadMessageID != old.ID {
		t.Fatalf("legacy bot view = %+v", view.Bot)
	}
	if _, err := os.Stat(filepath.Join(h.store.DataDir(), "bots", "b_legacy", "read.json")); err != nil {
		t.Fatalf("legacy read.json not created: %v", err)
	}
	// Corrupt read.json recovers the same way.
	if err := os.WriteFile(filepath.Join(h.store.DataDir(), "bots", "b_legacy", "read.json"), []byte("{bad"), 0o644); err != nil {
		t.Fatal(err)
	}
	view, err = h.svc.GetBot(context.Background(), "legacy")
	if err != nil || view.Bot.UnreadCount != 0 || view.Bot.LastReadMessageID == nil || *view.Bot.LastReadMessageID != old.ID {
		t.Fatalf("corrupt read view = %+v, %v", view.Bot, err)
	}
	// Reading message before now => new bot message increments unread.
	time.Sleep(2 * time.Millisecond)
	if _, err := h.svc.SendToUser(context.Background(), "legacy", "new", nil); err != nil {
		t.Fatal(err)
	}
	view, _ = h.svc.GetBot(context.Background(), "legacy")
	if view.Bot.UnreadCount != 1 {
		t.Fatalf("unread after new bot message = %+v", view.Bot)
	}
}
