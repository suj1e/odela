package store_test

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/model"
	"github.com/suj1e/odela/apps/core/internal/store"
)

func TestReadStateMigrationCorruptAndSave(t *testing.T) {
	st := newStore(t)
	if err := st.SaveMeta(model.BotMeta{ID: "odela", Name: "odela"}); err != nil {
		t.Fatal(err)
	}
	// Empty timeline -> null cursor.
	state, err := st.EnsureReadState("odela")
	if err != nil || state.LastReadMessageID != nil || state.UpdatedAt == "" {
		t.Fatalf("empty read state = %+v, %v", state, err)
	}
	if _, err := os.Stat(filepath.Join(st.DataDir(), "bots", "odela", "read.json")); err != nil {
		t.Fatalf("read.json missing: %v", err)
	}
	msg1 := model.Message{ID: "m_000000000001", TS: "2026-01-01T00:00:00.000Z", Role: model.RoleBot, Kind: model.KindText, Text: "one"}
	msg2 := model.Message{ID: "m_000000000002", TS: "2026-01-01T00:00:01.000Z", Role: model.RoleUser, Kind: model.KindText, Text: "two"}
	for _, m := range []model.Message{msg1, msg2} {
		if err := st.AppendMessage("odela", m); err != nil {
			t.Fatal(err)
		}
	}
	// Existing valid read.json is preserved.
	state, err = st.EnsureReadState("odela")
	if err != nil || state.LastReadMessageID != nil {
		t.Fatalf("existing state = %+v, %v", state, err)
	}
	// Remove read.json -> legacy migration to last message id.
	_ = os.Remove(filepath.Join(st.DataDir(), "bots", "odela", "read.json"))
	state, err = st.EnsureReadState("odela")
	if err != nil || state.LastReadMessageID == nil || *state.LastReadMessageID != msg2.ID {
		t.Fatalf("legacy migration state = %+v, %v", state, err)
	}
	// Corrupt read.json is treated as missing and reset to last message id.
	readPath := filepath.Join(st.DataDir(), "bots", "odela", "read.json")
	if err := os.WriteFile(readPath, []byte("{broken"), 0o644); err != nil {
		t.Fatal(err)
	}
	state, err = st.EnsureReadState("odela")
	if err != nil || state.LastReadMessageID == nil || *state.LastReadMessageID != msg2.ID {
		t.Fatalf("corrupt reset state = %+v, %v", state, err)
	}
	cursor := msg1.ID
	if err := st.SaveReadState("odela", model.ReadState{LastReadMessageID: &cursor, UpdatedAt: "2026-01-02T00:00:00.000Z"}); err != nil {
		t.Fatal(err)
	}
	state, err = st.EnsureReadState("odela")
	if err != nil || state.LastReadMessageID == nil || *state.LastReadMessageID != cursor {
		t.Fatalf("saved state = %+v, %v", state, err)
	}
}

func testAttachment(id, name, mime, kind, sha string, size int64) model.Attachment {
	return model.Attachment{ID: id, Name: name, Mime: mime, Size: size, SHA256: sha, Kind: kind}
}

func TestAttachmentStorageReadChunksDiscardAndGC(t *testing.T) {
	st := newStore(t)
	if err := st.SaveMeta(model.BotMeta{ID: "odela", Name: "odela"}); err != nil {
		t.Fatal(err)
	}
	sha := strings.Repeat("a", 64)
	blob := []byte("hello world")
	att := testAttachment("a_000000000001", "note.txt", "text/plain", "file", sha, int64(len(blob)))
	if err := st.SaveAttachment("odela", att, blob); err != nil {
		t.Fatalf("SaveAttachment: %v", err)
	}
	if err := st.SaveAttachment("odela", att, blob); err == nil {
		t.Fatal("duplicate attachment id should fail")
	}
	dir, err := st.AttachmentDir("odela", att.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dir, "meta.json")); err != nil {
		t.Fatalf("meta.json missing: %v", err)
	}
	if data, err := os.ReadFile(filepath.Join(dir, "blob")); err != nil || string(data) != string(blob) {
		t.Fatalf("blob = %q, %v", data, err)
	}
	if _, err := st.AttachmentDir("odela", "../evil"); !errors.Is(err, store.ErrInvalidAttachmentID) {
		t.Fatalf("invalid attachment id err = %v", err)
	}
	meta, err := st.ReadAttachmentMeta("odela", att.ID)
	if err != nil || meta.ID != att.ID || meta.Name != att.Name {
		t.Fatalf("ReadAttachmentMeta = %+v, %v", meta, err)
	}
	if _, err := st.ReadAttachmentMeta("odela", "a_999999999999"); !errors.Is(err, store.ErrAttachmentNotFound) {
		t.Fatalf("missing meta err = %v", err)
	}
	data, size, mime, eof, err := st.ReadAttachmentChunk("odela", att.ID, 0, 5)
	if err != nil || string(data) != "hello" || size != int64(len(blob)) || mime != "text/plain" || eof {
		t.Fatalf("chunk1 = %q size=%d mime=%q eof=%v err=%v", data, size, mime, eof, err)
	}
	data, _, _, eof, err = st.ReadAttachmentChunk("odela", att.ID, 5, 100)
	if err != nil || string(data) != " world" || !eof {
		t.Fatalf("chunk2 = %q eof=%v err=%v", data, eof, err)
	}
	if _, _, _, _, err := st.ReadAttachmentChunk("odela", att.ID, 999, 5); !errors.Is(err, store.ErrAttachmentOffset) {
		t.Fatalf("offset err = %v", err)
	}
	data, _, _, eof, err = st.ReadAttachmentChunk("odela", att.ID, int64(len(blob)), 5)
	if err != nil || len(data) != 0 || !eof {
		t.Fatalf("offset at size = %q eof=%v err=%v", data, eof, err)
	}
	// Blob size mismatch -> not found.
	if err := os.WriteFile(filepath.Join(dir, "blob"), []byte("short"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := st.ReadAttachmentMeta("odela", att.ID); !errors.Is(err, store.ErrAttachmentNotFound) {
		t.Fatalf("size mismatch err = %v", err)
	}
	if err := os.WriteFile(filepath.Join(dir, "blob"), blob, 0o644); err != nil {
		t.Fatal(err)
	}
	// Unreferenced discard works; referenced returns ErrAttachmentInUse.
	if err := st.DiscardAttachment("odela", att.ID); err != nil {
		t.Fatalf("discard unreferenced: %v", err)
	}
	if err := st.DiscardAttachment("odela", att.ID); !errors.Is(err, store.ErrAttachmentNotFound) {
		t.Fatalf("discard missing err = %v", err)
	}
	if err := st.SaveAttachment("odela", att, blob); err != nil {
		t.Fatal(err)
	}
	msg := model.Message{
		ID: "m_000000000003", TS: "2026-01-01T00:00:00.000Z", Role: model.RoleUser,
		Kind: model.KindText, Text: "", Attachments: []model.Attachment{att},
	}
	if err := st.AppendMessage("odela", msg); err != nil {
		t.Fatal(err)
	}
	if err := st.DiscardAttachment("odela", att.ID); !errors.Is(err, store.ErrAttachmentInUse) {
		t.Fatalf("discard referenced err = %v", err)
	}
	// GC: keep referenced even if old; remove old unreferenced and staging dirs.
	att2 := testAttachment("a_000000000002", "old.txt", "text/plain", "file", sha, int64(len(blob)))
	if err := st.SaveAttachment("odela", att2, blob); err != nil {
		t.Fatal(err)
	}
	dir2, _ := st.AttachmentDir("odela", att2.ID)
	old := time.Now().Add(-48 * time.Hour)
	_ = os.Chtimes(dir, old, old)
	_ = os.Chtimes(dir2, old, old)
	base, _ := st.AttachmentsDir("odela")
	staging := filepath.Join(base, ".staging-left")
	_ = os.MkdirAll(staging, 0o755)
	if err := st.GCBotAttachments("odela", time.Now(), 24*time.Hour); err != nil {
		t.Fatalf("GC: %v", err)
	}
	if _, err := os.Stat(dir); err != nil {
		t.Fatalf("referenced attachment removed by GC: %v", err)
	}
	if _, err := os.Stat(dir2); !os.IsNotExist(err) {
		t.Fatalf("old unreferenced attachment kept: %v", err)
	}
	if _, err := os.Stat(staging); !os.IsNotExist(err) {
		t.Fatalf("staging dir kept: %v", err)
	}
}

func TestDecodeMessageAttachmentsAndEmptyTextRules(t *testing.T) {
	st := newStore(t)
	if err := st.SaveMeta(model.BotMeta{ID: "odela", Name: "odela"}); err != nil {
		t.Fatal(err)
	}
	dir, _ := st.BotDir("odela")
	att := testAttachment("a_000000000001", "a.png", "image/png", "image", strings.Repeat("b", 64), 10)
	lines := []string{}
	add := func(v any) {
		raw, _ := json.Marshal(v)
		lines = append(lines, string(raw))
	}
	add(map[string]any{"id": "m_000000000001", "ts": "2026-01-01T00:00:00.000Z", "role": "bot", "kind": "text", "text": "", "attachments": []model.Attachment{att}})
	add(map[string]any{"id": "m_000000000002", "ts": "2026-01-01T00:00:01.000Z", "role": "bot", "kind": "text", "text": ""})
	dup := map[string]any{"id": "m_000000000003", "ts": "2026-01-01T00:00:02.000Z", "role": "bot", "kind": "text", "text": "", "attachments": []model.Attachment{att, att}}
	add(dup)
	bad := att
	bad.ID = "a_zzzzzzzzzzzz"
	add(map[string]any{"id": "m_000000000004", "ts": "2026-01-01T00:00:03.000Z", "role": "bot", "kind": "text", "text": "x", "attachments": []model.Attachment{bad}})
	if err := os.WriteFile(filepath.Join(dir, "messages.jsonl"), []byte(strings.Join(lines, "\n")+"\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	msgs, err := st.ReadMessages("odela")
	if err != nil {
		t.Fatal(err)
	}
	if len(msgs) != 1 || msgs[0].ID != "m_000000000001" || len(msgs[0].Attachments) != 1 || msgs[0].Text != "" {
		t.Fatalf("decoded messages = %+v", msgs)
	}
}
