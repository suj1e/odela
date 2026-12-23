package service

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/model"
)

func TestBuildSnippet(t *testing.T) {
	cases := []struct {
		text, query string
		wantOK      bool
	}{
		{"你好世界", "世界", true},
		{"Hello World", "hello", true},
		{"one two three", "four", false},
		{"  line1\n\tline2   line3 ", "LINE3", true},
	}
	for _, tc := range cases {
		got, ok := buildSnippet(tc.text, tc.query)
		if ok != tc.wantOK {
			t.Errorf("buildSnippet(%q,%q) ok=%v want %v", tc.text, tc.query, ok, tc.wantOK)
			continue
		}
		if !ok {
			continue
		}
		if strings.Contains(got, "\n") || strings.Contains(got, "\t") || strings.Contains(got, "  ") {
			t.Errorf("snippet not whitespace-folded: %q", got)
		}
		if n := len([]rune(got)); n > maxSnippetRunes {
			t.Errorf("snippet runes = %d > %d: %q", n, maxSnippetRunes, got)
		}
	}
	long := strings.Repeat("a", 200) + " NEEDLE " + strings.Repeat("b", 200)
	snip, ok := buildSnippet(long, "needle")
	if !ok || !strings.HasPrefix(snip, "…") || !strings.HasSuffix(snip, "…") || !strings.Contains(strings.ToUpper(snip), "NEEDLE") {
		t.Fatalf("long snippet = %q ok=%v", snip, ok)
	}
	if n := len([]rune(snip)); n > maxSnippetRunes {
		t.Fatalf("long snippet runes = %d", n)
	}
	chinese := strings.Repeat("字", 200) + "匹配" + strings.Repeat("词", 200)
	cn, ok := buildSnippet(chinese, "匹配")
	if !ok || len([]rune(cn)) > maxSnippetRunes || !strings.Contains(cn, "匹配") {
		t.Fatalf("chinese snippet = %q ok=%v", cn, ok)
	}
}

func mustAppend(t *testing.T, h *serviceHarness, botID, id, ts string, role model.Role, text string) {
	t.Helper()
	msg := model.Message{ID: id, TS: ts, Role: role, Kind: model.KindText, Text: text}
	if err := h.store.AppendMessage(botID, msg); err != nil {
		t.Fatalf("append %s: %v", id, err)
	}
}

func TestSearchQueryAndContext(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	h.seedBot(t, "b_alpha", "alpha", "")
	h.seedBot(t, "b_alphabet", "alphabet", "")
	h.seedBot(t, "b_beta", "beta", "")
	mustAppend(t, h, "b_alpha", "m_000000000001", "2026-01-01T00:00:00.000Z", model.RoleUser, "Hello World literal a.*b")
	mustAppend(t, h, "b_alpha", "m_000000000002", "2026-01-02T00:00:00.000Z", model.RoleBot, "second hello line\nwith   tabs\tand spaces")
	mustAppend(t, h, "b_alpha", "m_000000000003", "2026-01-03T00:00:00.000Z", model.RoleSystem, "SYSTEM hello failure")
	mustAppend(t, h, "b_beta", "m_000000000004", "2026-01-02T00:00:00.000Z", model.RoleBot, "hello from beta 中文")
	mustAppend(t, h, "b_beta", "m_000000000005", "2026-01-04T00:00:00.000Z", model.RoleBot, "中文匹配测试")

	res, err := h.svc.SearchQuery(ctx, "  hello ", "", nil)
	if err != nil {
		t.Fatalf("SearchQuery hello: %v", err)
	}
	if len(res.Bots) != 0 || len(res.Messages) != 4 {
		t.Fatalf("hello result = %+v", res)
	}
	wantOrder := []string{"m_000000000003", "m_000000000002", "m_000000000004", "m_000000000001"}
	for i, id := range wantOrder {
		if res.Messages[i].Message.ID != id {
			t.Fatalf("hit[%d] = %s, want %s", i, res.Messages[i].Message.ID, id)
		}
		if res.Messages[i].BotID == "" || res.Messages[i].Snippet == "" {
			t.Fatalf("hit missing botId/snippet: %+v", res.Messages[i])
		}
	}
	for _, hit := range res.Messages {
		if strings.Contains(hit.Snippet, "\n") || strings.Contains(hit.Snippet, "  ") {
			t.Fatalf("snippet not folded: %q", hit.Snippet)
		}
	}

	botsRes, err := h.svc.SearchQuery(ctx, "ALP", "", nil)
	if err != nil || len(botsRes.Bots) != 2 || botsRes.Bots[0].ID != "b_alpha" || botsRes.Bots[1].ID != "b_alphabet" {
		t.Fatalf("bot name search = %+v, %v", botsRes, err)
	}
	filtered, err := h.svc.SearchQuery(ctx, "hello", "beta", nil)
	if err != nil || len(filtered.Messages) != 1 || filtered.Messages[0].Message.ID != "m_000000000004" {
		t.Fatalf("botId filtered search = %+v, %v", filtered, err)
	}
	cnRes, err := h.svc.SearchQuery(ctx, "中文", "beta", nil)
	if err != nil || len(cnRes.Messages) != 2 {
		t.Fatalf("chinese search = %+v, %v", cnRes, err)
	}
	literal, err := h.svc.SearchQuery(ctx, "a.*b", "", nil)
	if err != nil || len(literal.Messages) != 1 || literal.Messages[0].Message.ID != "m_000000000001" {
		t.Fatalf("literal regex-like search = %+v, %v", literal, err)
	}
	limit := 2
	limited, err := h.svc.SearchQuery(ctx, "hello", "", &limit)
	if err != nil || len(limited.Messages) != 2 || limited.Messages[0].Message.ID != "m_000000000003" {
		t.Fatalf("limited search = %+v, %v", limited, err)
	}
	none, err := h.svc.SearchQuery(ctx, "zzz-not-found", "", nil)
	if err != nil || none.Bots == nil || none.Messages == nil || len(none.Bots) != 0 || len(none.Messages) != 0 {
		t.Fatalf("empty search = %#v, %v", none, err)
	}
	raw, _ := json.Marshal(none)
	if string(raw) != `{"bots":[],"messages":[]}` {
		t.Fatalf("empty search JSON = %s", raw)
	}

	badQuery := strings.Repeat("x", 201)
	_, err = h.svc.SearchQuery(ctx, badQuery, "", nil)
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	_, err = h.svc.SearchQuery(ctx, "   ", "", nil)
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	for _, l := range []int{0, -1, 101} {
		bad := l
		_, err = h.svc.SearchQuery(ctx, "hello", "", &bad)
		requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	}
	_, err = h.svc.SearchQuery(ctx, "hello", "nope", nil)
	requireAppError(t, err, model.CodeBotNotFound, model.KindBotNotFound)

	// messages.context windowing.
	h.seedBot(t, "b_ctx", "ctx", "")
	for i := 0; i < 10; i++ {
		id := fmt.Sprintf("m_%012x", 100+i)
		ts := fmt.Sprintf("2026-01-01T00:00:%02d.000Z", i)
		mustAppend(t, h, "b_ctx", id, ts, model.RoleUser, fmt.Sprintf("msg %d", i))
	}
	targetID := fmt.Sprintf("m_%012x", 104)
	firstID := fmt.Sprintf("m_%012x", 100)
	lastID := fmt.Sprintf("m_%012x", 109)
	winLimit := 5
	win, err := h.svc.MessagesContext(ctx, "ctx", targetID, &winLimit)
	if err != nil || len(win.Messages) != 5 || win.Messages[0].ID != fmt.Sprintf("m_%012x", 102) || win.Messages[4].ID != fmt.Sprintf("m_%012x", 106) {
		t.Fatalf("context window = %+v, %v", win.Messages, err)
	}
	allWin, err := h.svc.MessagesContext(ctx, "ctx", targetID, nil)
	if err != nil || len(allWin.Messages) != 10 {
		t.Fatalf("default context = %d, %v", len(allWin.Messages), err)
	}
	one := 1
	single, err := h.svc.MessagesContext(ctx, "ctx", targetID, &one)
	if err != nil || len(single.Messages) != 1 || single.Messages[0].ID != targetID {
		t.Fatalf("limit 1 context = %+v, %v", single.Messages, err)
	}
	three := 3
	startWin, err := h.svc.MessagesContext(ctx, "ctx", firstID, &three)
	if err != nil || len(startWin.Messages) != 3 || startWin.Messages[0].ID != firstID {
		t.Fatalf("start window = %+v, %v", startWin.Messages, err)
	}
	endWin, err := h.svc.MessagesContext(ctx, "ctx", lastID, &three)
	if err != nil || len(endWin.Messages) != 3 || endWin.Messages[2].ID != lastID {
		t.Fatalf("end window = %+v, %v", endWin.Messages, err)
	}
	_, err = h.svc.MessagesContext(ctx, "ctx", "m_ffffffffffff", nil)
	requireAppError(t, err, model.CodeMessageNotFound, model.KindMessageNotFound)
	badCtxLimit := 201
	_, err = h.svc.MessagesContext(ctx, "ctx", targetID, &badCtxLimit)
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	zeroCtx := 0
	_, err = h.svc.MessagesContext(ctx, "ctx", targetID, &zeroCtx)
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	_, err = h.svc.MessagesContext(ctx, "nope", "m_000000000064", nil)
	requireAppError(t, err, model.CodeBotNotFound, model.KindBotNotFound)
}

func TestSearchPerformanceBaseline(t *testing.T) {
	h := newHarness(t)
	h.seedBot(t, "b_big", "big", "")
	dir, err := h.store.BotDir("b_big")
	if err != nil {
		t.Fatal(err)
	}
	var b strings.Builder
	for i := 0; i < 5000; i++ {
		text := strings.Repeat("lorem ipsum ", 6)
		if i == 2500 {
			text = "unique needle alpha beta gamma"
		}
		fmt.Fprintf(&b, `{"id":"m_%012x","ts":"2026-01-01T00:00:00.000Z","role":"user","kind":"text","text":%q}`+"\n", i, text)
	}
	if err := os.WriteFile(filepath.Join(dir, "messages.jsonl"), []byte(b.String()), 0o644); err != nil {
		t.Fatal(err)
	}
	start := time.Now()
	res, err := h.svc.SearchQuery(context.Background(), "NEEDLE", "big", nil)
	elapsed := time.Since(start)
	if err != nil || len(res.Messages) != 1 {
		t.Fatalf("baseline search = %+v, %v", res, err)
	}
	t.Logf("search over 5000 messages took %s", elapsed)
	if elapsed > 5*time.Second {
		t.Fatalf("search too slow: %s", elapsed)
	}
}
