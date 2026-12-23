package service

import (
	"bytes"
	"context"
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/model"
)

func writeTempFile(t *testing.T, dir, name string, data []byte) string {
	t.Helper()
	p := filepath.Join(dir, name)
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, data, 0o644); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestAttachmentImportReadDiscardAndDelivery(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	h.seedBot(t, "b_a", "alpha", "tA")
	h.seedBot(t, "b_b", "beta", "tB")
	h.seedTerminal(t, "tA", "alpha", "idle")
	h.seedTerminal(t, "tB", "beta", "idle")
	srcDir := t.TempDir()
	pngData := append([]byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a}, []byte("png-body")...)
	pngPath := writeTempFile(t, srcDir, "shot.png", pngData)

	imported, err := h.svc.ImportAttachment(ctx, "alpha", pngPath)
	if err != nil {
		t.Fatalf("ImportAttachment: %v", err)
	}
	att := imported.Attachment
	if !model.ValidAttachment(att) || att.Name != "shot.png" || att.Mime != "image/png" || att.Kind != model.AttachmentKindImage || att.Size != int64(len(pngData)) {
		t.Fatalf("imported attachment = %+v", att)
	}
	dir, _ := h.store.AttachmentDir("b_a", att.ID)
	blobPath := filepath.Join(dir, "blob")
	if data, err := os.ReadFile(blobPath); err != nil || !bytes.Equal(data, pngData) {
		t.Fatalf("stored blob mismatch: %v", err)
	}
	metaRaw, _ := os.ReadFile(filepath.Join(dir, "meta.json"))
	if strings.Contains(string(metaRaw), srcDir) {
		t.Fatalf("meta.json leaked source path: %s", metaRaw)
	}
	if _, err := os.Stat(pngPath); err != nil {
		t.Fatalf("source file should remain untouched: %v", err)
	}

	full, err := h.svc.ReadAttachment(ctx, "alpha", att.ID, nil, nil)
	if err != nil || full.Mime != "image/png" || full.Offset != 0 || full.Size != att.Size || !full.EOF {
		t.Fatalf("ReadAttachment full = %+v, %v", full, err)
	}
	if data, _ := base64.StdEncoding.DecodeString(full.Data); !bytes.Equal(data, pngData) {
		t.Fatalf("full data mismatch")
	}
	off := int64(2)
	lim := int64(4)
	part, err := h.svc.ReadAttachment(ctx, "alpha", att.ID, &off, &lim)
	if err != nil || part.EOF || part.Offset != 2 || part.Size != att.Size {
		t.Fatalf("partial read = %+v, %v", part, err)
	}
	if data, _ := base64.StdEncoding.DecodeString(part.Data); !bytes.Equal(data, pngData[2:6]) {
		t.Fatalf("partial bytes = %x, want %x", data, pngData[2:6])
	}
	atEnd := att.Size
	eof, err := h.svc.ReadAttachment(ctx, "alpha", att.ID, &atEnd, nil)
	if err != nil || !eof.EOF || eof.Data != "" {
		t.Fatalf("read at size = %+v, %v", eof, err)
	}
	over := att.Size + 1
	_, err = h.svc.ReadAttachment(ctx, "alpha", att.ID, &over, nil)
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	zero := int64(0)
	_, err = h.svc.ReadAttachment(ctx, "alpha", att.ID, nil, &zero)
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	tooBig := int64(model.MaxAttachmentChunk + 1)
	_, err = h.svc.ReadAttachment(ctx, "alpha", att.ID, nil, &tooBig)
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	_, err = h.svc.ReadAttachment(ctx, "alpha", "bad", nil, nil)
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	_, err = h.svc.ReadAttachment(ctx, "alpha", "a_ffffffffffff", nil, nil)
	requireAppError(t, err, model.CodeAttachmentNotFound, model.KindAttachmentNotFound)
	_, err = h.svc.ReadAttachment(ctx, "beta", att.ID, nil, nil)
	requireAppError(t, err, model.CodeAttachmentNotFound, model.KindAttachmentNotFound)

	sub := h.hub.Subscribe()
	defer sub.Close()
	emptySend, err := h.svc.SendToBot(ctx, "alpha", "", []string{att.ID})
	if err != nil || !emptySend.Delivered || emptySend.Message.Text != "" || len(emptySend.Message.Attachments) != 1 {
		t.Fatalf("attachment-only SendToBot = %+v, %v", emptySend, err)
	}
	st := h.fakeState(t)
	term := st.Terminals["tA"]
	wantLine := "[附件] shot.png → " + blobPath
	if term == nil || len(term.Sent) != 1 || term.Sent[0] != wantLine {
		t.Fatalf("delivered attachment-only text = %#v, want %q", term.Sent, wantLine)
	}
	withText, err := h.svc.SendToBot(ctx, "alpha", "hello", []string{att.ID})
	if err != nil || !withText.Delivered {
		t.Fatalf("SendToBot with text = %+v, %v", withText, err)
	}
	st = h.fakeState(t)
	if got := st.Terminals["tA"].Sent[1]; got != "hello\n\n"+wantLine {
		t.Fatalf("delivered text = %q", got)
	}
	events := takeEvents(sub.C)
	if len(events) != 2 || events[0].Type != model.EventMessageCreated || events[0].Message == nil || len(events[0].Message.Attachments) != 1 || events[1].Message == nil || len(events[1].Message.Attachments) != 1 {
		t.Fatalf("attachment message events = %+v", events)
	}
	for _, ev := range events {
		if ev.Type == model.EventBotUnread {
			t.Fatalf("user attachment message emitted bot.unread: %+v", ev)
		}
	}

	botMsg, err := h.svc.SendToUser(ctx, "alpha", "", []string{att.ID})
	if err != nil || botMsg.Message.Role != model.RoleBot || len(botMsg.Message.Attachments) != 1 {
		t.Fatalf("SendToUser attachment-only = %+v, %v", botMsg, err)
	}
	events = takeEvents(sub.C)
	if len(events) != 2 || events[0].Type != model.EventMessageCreated || events[1].Type != model.EventBotUnread {
		t.Fatalf("sendToUser attachment events = %+v", events)
	}
	_, err = h.svc.AskUser(ctx, "alpha", "", nil, []string{att.ID})
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	question, err := h.svc.AskUser(ctx, "alpha", "with image?", nil, []string{att.ID})
	if err != nil || len(question.Message.Attachments) != 1 {
		t.Fatalf("AskUser with attachment = %+v, %v", question, err)
	}
	answered, err := h.svc.Answer(ctx, "alpha", question.Message.ID, "", []string{att.ID})
	if err != nil || !answered.Delivered || len(answered.Message.Attachments) != 1 || answered.Question.Answered == nil || !*answered.Question.Answered {
		t.Fatalf("Answer attachment-only = %+v, %v", answered, err)
	}
	if last := h.fakeState(t).Terminals["tA"].Sent; last[len(last)-1] != wantLine {
		t.Fatalf("answer delivered text = %q, want %q", last[len(last)-1], wantLine)
	}

	// Attachment reference validation errors.
	_, err = h.svc.SendToBot(ctx, "alpha", "x", []string{att.ID, att.ID})
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	_, err = h.svc.SendToBot(ctx, "alpha", "x", []string{"bad"})
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	_, err = h.svc.SendToBot(ctx, "alpha", "x", []string{"a_ffffffffffff"})
	requireAppError(t, err, model.CodeAttachmentNotFound, model.KindAttachmentNotFound)
	_, err = h.svc.SendToBot(ctx, "beta", "x", []string{att.ID})
	requireAppError(t, err, model.CodeAttachmentNotFound, model.KindAttachmentNotFound)
	tooMany := make([]string, model.MaxAttachmentsPerMessage+1)
	for i := range tooMany {
		tooMany[i] = att.ID
	}
	_, err = h.svc.SendToBot(ctx, "alpha", "x", tooMany)
	requireAppError(t, err, model.CodeTooManyAttachments, model.KindTooManyAttachments)

	// Discard: referenced -> in_use; unreferenced -> removed.
	_, err = h.svc.DiscardAttachment(ctx, "alpha", att.ID)
	requireAppError(t, err, model.CodeAttachmentInUse, model.KindAttachmentInUse)
	unusedFile := writeTempFile(t, srcDir, "notes.txt", []byte("unused notes"))
	unused, err := h.svc.ImportAttachment(ctx, "alpha", unusedFile)
	if err != nil {
		t.Fatalf("import unused: %v", err)
	}
	if res, err := h.svc.DiscardAttachment(ctx, "alpha", unused.Attachment.ID); err != nil || !res.Discarded {
		t.Fatalf("discard unused = %+v, %v", res, err)
	}
	_, err = h.svc.DiscardAttachment(ctx, "alpha", unused.Attachment.ID)
	requireAppError(t, err, model.CodeAttachmentNotFound, model.KindAttachmentNotFound)
	_, err = h.svc.DiscardAttachment(ctx, "alpha", "bad")
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)

	// Delete removes the record dir including attachments.
	if _, err := h.svc.DeleteBot(ctx, "alpha"); err != nil {
		t.Fatalf("DeleteBot: %v", err)
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Fatalf("attachment dir survived bot delete: %v", err)
	}
}

func TestAttachmentImportErrorMapping(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	h.seedBot(t, "b_a", "alpha", "")
	dir := t.TempDir()
	if _, err := h.svc.ImportAttachment(ctx, "alpha", "relative.txt"); err != nil {
		requireAppError(t, err, model.CodeAttachmentInvalid, model.KindAttachmentInvalid)
	} else {
		t.Fatal("relative path accepted")
	}
	_, err := h.svc.ImportAttachment(ctx, "alpha", filepath.Join(dir, "missing.txt"))
	requireAppError(t, err, model.CodeAttachmentInvalid, model.KindAttachmentInvalid)
	_, err = h.svc.ImportAttachment(ctx, "alpha", dir)
	requireAppError(t, err, model.CodeAttachmentInvalid, model.KindAttachmentInvalid)
	empty := writeTempFile(t, dir, "empty.txt", nil)
	_, err = h.svc.ImportAttachment(ctx, "alpha", empty)
	requireAppError(t, err, model.CodeAttachmentInvalid, model.KindAttachmentInvalid)
	html := writeTempFile(t, dir, "safe.txt", []byte("<html><script>x</script></html>"))
	_, err = h.svc.ImportAttachment(ctx, "alpha", html)
	requireAppError(t, err, model.CodeUnsupportedAttachmentType, model.KindUnsupportedAttachmentType)
	zip := writeTempFile(t, dir, "a.zip", []byte{0x50, 0x4b, 0x03, 0x04, 1})
	_, err = h.svc.ImportAttachment(ctx, "alpha", zip)
	requireAppError(t, err, model.CodeUnsupportedAttachmentType, model.KindUnsupportedAttachmentType)
	tooBig := filepath.Join(dir, "big.bin")
	f, err := os.Create(tooBig)
	if err != nil {
		t.Fatal(err)
	}
	if err := f.Truncate(model.MaxAttachmentSize + 1); err != nil {
		t.Fatal(err)
	}
	_ = f.Close()
	_, err = h.svc.ImportAttachment(ctx, "alpha", tooBig)
	requireAppError(t, err, model.CodeAttachmentTooLarge, model.KindAttachmentTooLarge)
	_, err = h.svc.ImportAttachment(ctx, "nope", writeTempFile(t, dir, "ok.txt", []byte("ok")))
	requireAppError(t, err, model.CodeBotNotFound, model.KindBotNotFound)

	jsonPath := writeTempFile(t, dir, "data.json", []byte(`{"ok":true}`))
	imported, err := h.svc.ImportAttachment(ctx, "alpha", jsonPath)
	if err != nil || imported.Attachment.Mime != "application/json" || imported.Attachment.Kind != "file" {
		t.Fatalf("json import = %+v, %v", imported, err)
	}
	// Sniff happens by content, not extension.
	disguised := writeTempFile(t, dir, "not-image.txt", []byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7})
	imported, err = h.svc.ImportAttachment(ctx, "alpha", disguised)
	if err != nil || imported.Attachment.Mime != "image/png" {
		t.Fatalf("disguised png import = %+v, %v", imported, err)
	}
}

func TestInitGCAndReadStateForExistingBots(t *testing.T) {
	h := newHarness(t)
	meta := h.seedBot(t, "b_gc", "gcbot", "")
	sha := strings.Repeat("c", 64)
	att := model.Attachment{ID: "a_000000000009", Name: "old.txt", Mime: "text/plain", Size: 1, SHA256: sha, Kind: "file"}
	if err := h.store.SaveAttachment(meta.ID, att, []byte("x")); err != nil {
		t.Fatal(err)
	}
	dir, _ := h.store.AttachmentDir(meta.ID, att.ID)
	old := time.Now().Add(-48 * time.Hour)
	_ = os.Chtimes(dir, old, old)
	// Seed a legacy message so read.json migration points at it.
	msg := model.Message{ID: "m_000000000020", TS: "2026-01-01T00:00:00.000Z", Role: model.RoleBot, Kind: model.KindText, Text: "legacy"}
	if err := h.store.AppendMessage(meta.ID, msg); err != nil {
		t.Fatal(err)
	}
	if err := h.svc.Init(context.Background()); err != nil {
		t.Fatalf("Init: %v", err)
	}
	if _, err := os.Stat(dir); !os.IsNotExist(err) {
		t.Fatalf("Init GC did not remove old orphan attachment: %v", err)
	}
	state, err := h.store.EnsureReadState(meta.ID)
	if err != nil || state.LastReadMessageID == nil || *state.LastReadMessageID != msg.ID {
		t.Fatalf("Init read state = %+v, %v", state, err)
	}
}
