package store_test

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/model"
	"github.com/suj1e/odela/apps/core/internal/store"
)

func newStore(t *testing.T) *store.Store {
	t.Helper()
	st, err := store.New(t.TempDir(), nil)
	if err != nil {
		t.Fatalf("store.New: %v", err)
	}
	return st
}

func TestEnsureConfigCreatesDefaultAndPreservesEdits(t *testing.T) {
	st := newStore(t)
	cfg, err := st.EnsureConfig()
	if err != nil {
		t.Fatalf("EnsureConfig: %v", err)
	}
	if cfg.DefaultAgent != "pi" {
		t.Fatalf("default agent = %q, want pi", cfg.DefaultAgent)
	}
	data, err := os.ReadFile(st.ConfigPath())
	if err != nil {
		t.Fatalf("read config: %v", err)
	}
	if !strings.Contains(string(data), `"default_agent": "pi"`) {
		t.Fatalf("config.json = %s", data)
	}
	if err := st.SaveConfig(model.Config{DefaultAgent: "claude"}); err != nil {
		t.Fatalf("SaveConfig: %v", err)
	}
	cfg, err = st.EnsureConfig()
	if err != nil || cfg.DefaultAgent != "claude" {
		t.Fatalf("EnsureConfig after save = %+v, %v", cfg, err)
	}
}

func TestMetaRoundTripSortingAndValidation(t *testing.T) {
	st := newStore(t)
	metas := []model.BotMeta{
		{ID: "b_1", Name: "zed", Color: "#111111", Workspace: "/w/zed", Agent: "pi", CreatedAt: "2026-01-02T00:00:00.000Z"},
		{ID: "b_2", Name: "amy", Color: "#222222", Workspace: "/w/amy", Agent: "pi", CreatedAt: "2026-01-02T00:00:00.000Z"},
		{ID: "odela", Name: "odela", Color: "#3ecf9a", Workspace: "/w/odela", Agent: "pi", CreatedAt: "2026-02-01T00:00:00.000Z"},
		{ID: "b_3", Name: "cat", Color: "#333333", Workspace: "/w/cat", Agent: "pi", CreatedAt: "2026-01-01T00:00:00.000Z"},
	}
	for _, meta := range metas {
		if err := st.SaveMeta(meta); err != nil {
			t.Fatalf("SaveMeta %s: %v", meta.ID, err)
		}
	}
	got, err := st.ListMeta()
	if err != nil {
		t.Fatalf("ListMeta: %v", err)
	}
	order := []string{}
	for _, meta := range got {
		order = append(order, meta.ID)
	}
	want := "odela,b_3,b_2,b_1"
	if strings.Join(order, ",") != want {
		t.Fatalf("order = %v, want %s", order, want)
	}
	if _, err := st.GetMeta("../escape"); !errors.Is(err, store.ErrInvalidBotID) {
		t.Fatalf("GetMeta invalid id err = %v, want ErrInvalidBotID", err)
	}
	if _, err := st.GetMeta("missing"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("GetMeta missing err = %v, want ErrNotFound", err)
	}
	if err := st.SaveMeta(model.BotMeta{ID: "../escape"}); !errors.Is(err, store.ErrInvalidBotID) {
		t.Fatalf("SaveMeta invalid id err = %v", err)
	}
	if err := st.DeleteBotDir("b_1"); err != nil {
		t.Fatalf("DeleteBotDir: %v", err)
	}
	if _, err := st.GetMeta("b_1"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("after delete err = %v", err)
	}
}

func TestMessagesCorruptLinesAndQuestionTolerance(t *testing.T) {
	st := newStore(t)
	botID := "odela"
	if err := st.SaveMeta(model.BotMeta{ID: botID, Name: botID}); err != nil {
		t.Fatalf("SaveMeta: %v", err)
	}
	dir, err := st.BotDir(botID)
	if err != nil {
		t.Fatalf("BotDir: %v", err)
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	lines := []string{
		`{"id":"m_1","ts":"2026-01-01T00:00:00.000Z","role":"user","kind":"text","text":"one"}`,
		`{not-json`,
		``,
		`{"id":"m_q","ts":"2026-01-01T00:00:01.000Z","role":"bot","kind":"question","text":"pick?","options":["a","b"]}`,
		`{"id":"m_bad","ts":"2026-01-01T00:00:02.000Z","role":"alien","kind":"text","text":"x"}`,
		`{"id":"m_2","ts":"2026-01-01T00:00:03.000Z","role":"bot","kind":"text","text":"two"}`,
	}
	if err := os.WriteFile(filepath.Join(dir, "messages.jsonl"), []byte(strings.Join(lines, "\n")+"\n"), 0o644); err != nil {
		t.Fatalf("write messages: %v", err)
	}
	msgs, err := st.ReadMessages(botID)
	if err != nil {
		t.Fatalf("ReadMessages: %v", err)
	}
	if len(msgs) != 3 {
		t.Fatalf("valid messages = %d, want 3: %+v", len(msgs), msgs)
	}
	if msgs[1].ID != "m_q" || msgs[1].Answered == nil || *msgs[1].Answered {
		t.Fatalf("question missing answered should read as false: %+v", msgs[1])
	}
	encoded, err := json.Marshal(msgs[1])
	if err != nil || !strings.Contains(string(encoded), `"answered":false`) {
		t.Fatalf("question JSON = %s, err=%v", encoded, err)
	}

	updated, err := st.MarkQuestionAnswered(botID, "m_q")
	if err != nil {
		t.Fatalf("MarkQuestionAnswered: %v", err)
	}
	if updated.Answered == nil || !*updated.Answered {
		t.Fatalf("updated = %+v", updated)
	}
	raw, err := os.ReadFile(filepath.Join(dir, "messages.jsonl"))
	if err != nil {
		t.Fatalf("read raw: %v", err)
	}
	if !strings.Contains(string(raw), `{not-json`) {
		t.Fatalf("corrupt line not preserved: %s", raw)
	}
	msgs, err = st.ReadMessages(botID)
	if err != nil || len(msgs) != 3 || !*msgs[1].Answered {
		t.Fatalf("after answer: %+v, %v", msgs, err)
	}
	if _, err := st.MarkQuestionAnswered(botID, "m_q"); !errors.Is(err, store.ErrAlreadyAnswered) {
		t.Fatalf("second answer err = %v", err)
	}
	if _, err := st.MarkQuestionAnswered(botID, "m_1"); !errors.Is(err, store.ErrNotQuestion) {
		t.Fatalf("non-question err = %v", err)
	}
	if _, err := st.MarkQuestionAnswered(botID, "missing"); !errors.Is(err, store.ErrMessageNotFound) {
		t.Fatalf("missing err = %v", err)
	}
}

func TestAppendMessageRoundTripAndEmptyList(t *testing.T) {
	st := newStore(t)
	empty, err := st.ReadMessages("odela")
	if err != nil || empty == nil || len(empty) != 0 {
		t.Fatalf("empty messages = %#v, err=%v", empty, err)
	}
	msg := model.Message{
		ID:   "m_x",
		TS:   "2026-01-01T00:00:00.000Z",
		Role: model.RoleUser,
		Kind: model.KindText,
		Text: "line1\nline2 \"quoted\"",
	}
	if err := st.AppendMessage("odela", msg); err != nil {
		t.Fatalf("AppendMessage: %v", err)
	}
	got, err := st.ReadMessages("odela")
	if err != nil || len(got) != 1 || got[0].Text != msg.Text {
		t.Fatalf("ReadMessages = %+v, err=%v", got, err)
	}
}
