package daemon_test

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/model"
)

func TestE2EM2UnreadAttachmentsUpdateSearchContext(t *testing.T) {
	f := newFixture(t)
	f.start(t)
	rpc := newRPCClient(t, f.socketPath)
	defer rpc.close()
	es := subscribeEvents(t, f.socketPath)

	// --- attachments.import / read / sendToBot delivery text ---
	srcDir := t.TempDir()
	pngData := append([]byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a}, []byte("png-e2e")...)
	pngPath := filepath.Join(srcDir, "shot.png")
	if err := os.WriteFile(pngPath, pngData, 0o644); err != nil {
		t.Fatal(err)
	}
	var imported model.ImportAttachmentResult
	rpc.mustResult(t, "attachments.import", map[string]any{"botId": "odela", "path": pngPath}, &imported)
	att := imported.Attachment
	if att.Mime != "image/png" || att.Kind != "image" || att.Name != "shot.png" || att.Size != int64(len(pngData)) {
		t.Fatalf("imported = %+v", att)
	}
	var chunk model.AttachmentsReadResult
	rpc.mustResult(t, "attachments.read", map[string]any{"botId": "odela", "attachmentId": att.ID, "offset": 0, "limit": 5}, &chunk)
	if chunk.EOF || chunk.Size != att.Size || chunk.Mime != "image/png" {
		t.Fatalf("read chunk = %+v", chunk)
	}
	if data, err := base64.StdEncoding.DecodeString(chunk.Data); err != nil || string(data) != string(pngData[:5]) {
		t.Fatalf("chunk bytes = %q, %v", data, err)
	}
	var sent model.SendToBotResult
	rpc.mustResult(t, "messages.sendToBot", map[string]any{"botId": "odela", "text": "", "attachments": []string{att.ID}}, &sent)
	if !sent.Delivered || sent.Message.Text != "" || len(sent.Message.Attachments) != 1 {
		t.Fatalf("attachment-only send = %+v", sent)
	}
	es.waitFor(t, 3*time.Second, func(e wireEvent) bool {
		return e.Type == model.EventMessageCreated && e.Message != nil &&
			e.Message.ID == sent.Message.ID && len(e.Message.Attachments) == 1
	})
	blobPath := filepath.Join(f.dataDir, "bots", "odela", "attachments", att.ID, "blob")
	st := f.state(t)
	_, term := findTerminalByName(st, "odela")
	if term == nil || len(term.Sent) != 1 || term.Sent[0] != "[附件] shot.png → "+blobPath {
		t.Fatalf("delivered attachment text = %+v, want blob %s", term, blobPath)
	}

	// --- unread: sendToUser emits message.created then bot.unread ---
	var botMsg model.MessageResult
	rpc.mustResult(t, "messages.sendToUser", map[string]any{"botId": "odela", "text": "bot reply hello"}, &botMsg)
	createdEv := es.waitFor(t, 3*time.Second, func(e wireEvent) bool {
		return e.Type == model.EventMessageCreated && e.Message != nil && e.Message.ID == botMsg.Message.ID
	})
	_ = createdEv
	unreadEv := es.waitFor(t, 3*time.Second, func(e wireEvent) bool {
		return e.Type == model.EventBotUnread && e.BotID == "odela"
	})
	if unreadEv.UnreadCount != 1 || string(unreadEv.LastReadMessageID) != "null" {
		t.Fatalf("unread event = %+v", unreadEv)
	}
	var listed model.ListBotsResult
	rpc.mustResult(t, "bots.list", nil, &listed)
	if len(listed.Bots) != 1 || listed.Bots[0].UnreadCount != 1 || listed.Bots[0].Avatar == "" {
		t.Fatalf("bots.list after unread = %+v", listed.Bots)
	}
	var marked model.MarkReadResult
	rpc.mustResult(t, "messages.markRead", map[string]any{"botId": "odela"}, &marked)
	if marked.BotID != "odela" || marked.UnreadCount != 0 || marked.LastReadMessageID == nil {
		t.Fatalf("markRead = %+v", marked)
	}
	es.waitFor(t, 3*time.Second, func(e wireEvent) bool {
		return e.Type == model.EventBotUnread && e.UnreadCount == 0
	})

	// --- attachments validation + discard ---
	unusedPath := filepath.Join(srcDir, "unused.txt")
	if err := os.WriteFile(unusedPath, []byte("unused notes"), 0o644); err != nil {
		t.Fatal(err)
	}
	var unused model.ImportAttachmentResult
	rpc.mustResult(t, "attachments.import", map[string]any{"botId": "odela", "path": unusedPath}, &unused)
	rpc.expectError(t, "attachments.discard", map[string]any{"botId": "odela", "attachmentId": att.ID}, -32014, model.KindAttachmentInUse)
	var discarded model.DiscardAttachmentResult
	rpc.mustResult(t, "attachments.discard", map[string]any{"botId": "odela", "attachmentId": unused.Attachment.ID}, &discarded)
	if !discarded.Discarded {
		t.Fatal("discard failed")
	}
	rpc.expectError(t, "attachments.discard", map[string]any{"botId": "odela", "attachmentId": unused.Attachment.ID}, -32010, model.KindAttachmentNotFound)
	rpc.expectError(t, "attachments.import", map[string]any{"botId": "odela", "path": "relative.txt"}, -32015, model.KindAttachmentInvalid)
	htmlPath := filepath.Join(srcDir, "evil.txt")
	_ = os.WriteFile(htmlPath, []byte("<html><script>x</script></html>"), 0o644)
	rpc.expectError(t, "attachments.import", map[string]any{"botId": "odela", "path": htmlPath}, -32011, model.KindUnsupportedAttachmentType)
	rpc.expectError(t, "messages.sendToBot", map[string]any{"botId": "odela", "text": "x", "attachments": []string{att.ID, att.ID}}, -32602, model.KindInvalidParams)
	rpc.expectError(t, "messages.sendToBot", map[string]any{"botId": "odela", "text": "x", "attachments": []string{"a_ffffffffffff"}}, -32010, model.KindAttachmentNotFound)
	tooMany := make([]string, 11)
	for i := range tooMany {
		tooMany[i] = att.ID
	}
	rpc.expectError(t, "messages.sendToBot", map[string]any{"botId": "odela", "text": "x", "attachments": tooMany}, -32013, model.KindTooManyAttachments)

	// --- bots.create with avatar / bots.update / bot.updated ---
	var created model.BotResult
	rpc.mustResult(t, "bots.create", map[string]any{"name": "alpha", "color": "#111111", "avatar": "blob-1"}, &created)
	alphaID := created.Bot.ID
	if created.Bot.Avatar != "blob-1" {
		t.Fatalf("created avatar = %+v", created.Bot)
	}
	es.waitFor(t, 3*time.Second, func(e wireEvent) bool {
		return e.Type == model.EventBotCreated && e.Bot != nil && e.Bot.ID == alphaID
	})
	rpc.expectError(t, "bots.create", map[string]any{"avatar": "blob-9"}, -32602, model.KindInvalidParams)
	rpc.expectError(t, "bots.update", map[string]any{"id": alphaID}, -32602, model.KindInvalidParams)
	rpc.expectError(t, "bots.update", map[string]any{"id": alphaID, "name": "odela"}, -32602, model.KindInvalidParams)
	rpc.expectError(t, "bots.update", map[string]any{"id": alphaID, "name": "Bad Name"}, -32003, model.KindInvalidBotName)
	rpc.expectError(t, "bots.update", map[string]any{"id": alphaID, "color": "red"}, -32004, model.KindInvalidColor)
	rpc.expectError(t, "bots.update", map[string]any{"id": alphaID, "avatar": "blob-9"}, -32602, model.KindInvalidParams)
	var updated model.BotResult
	rpc.mustResult(t, "bots.update", map[string]any{"id": alphaID, "name": "gamma", "color": "#AABBCC", "avatar": "blob-3"}, &updated)
	if updated.Bot.ID != alphaID || updated.Bot.Name != "gamma" || updated.Bot.Color != "#aabbcc" ||
		updated.Bot.Avatar != "blob-3" || updated.Bot.Workspace != created.Bot.Workspace ||
		updated.Bot.TerminalRef != created.Bot.TerminalRef {
		t.Fatalf("updated = %+v, created = %+v", updated.Bot, created.Bot)
	}
	es.waitFor(t, 3*time.Second, func(e wireEvent) bool {
		return e.Type == model.EventBotUpdated && e.Bot != nil && e.Bot.ID == alphaID && e.Bot.Name == "gamma"
	})
	rpc.expectError(t, "bots.get", map[string]any{"id": "alpha"}, -32001, model.KindBotNotFound)
	var byNew model.BotResult
	rpc.mustResult(t, "bots.get", map[string]any{"id": "gamma"}, &byNew)
	if byNew.Bot.ID != alphaID {
		t.Fatalf("resolve new name = %+v", byNew.Bot)
	}

	// --- search.query / messages.context ---
	var search model.SearchResult
	rpc.mustResult(t, "search.query", map[string]any{"query": "HELLO"}, &search)
	if len(search.Messages) != 1 || search.Messages[0].BotID != "odela" || search.Messages[0].Message.ID != botMsg.Message.ID {
		t.Fatalf("search hello = %+v", search)
	}
	if !strings.Contains(search.Messages[0].Snippet, "hello") {
		t.Fatalf("snippet = %q", search.Messages[0].Snippet)
	}
	var botSearch model.SearchResult
	rpc.mustResult(t, "search.query", map[string]any{"query": "gam"}, &botSearch)
	if len(botSearch.Bots) != 1 || botSearch.Bots[0].ID != alphaID {
		t.Fatalf("bot name search = %+v", botSearch)
	}
	var contextRes model.ListMessagesResult
	rpc.mustResult(t, "messages.context", map[string]any{"botId": "odela", "messageId": botMsg.Message.ID, "limit": 5}, &contextRes)
	foundTarget := false
	for _, m := range contextRes.Messages {
		if m.ID == botMsg.Message.ID {
			foundTarget = true
		}
	}
	if !foundTarget || len(contextRes.Messages) > 5 {
		t.Fatalf("context = %+v", contextRes.Messages)
	}
	rpc.expectError(t, "messages.context", map[string]any{"botId": "odela", "messageId": "m_ffffffffffff"}, -32002, model.KindMessageNotFound)
	rpc.expectError(t, "search.query", map[string]any{"query": "   "}, -32602, model.KindInvalidParams)

	// Delete renamed bot cleans its record (including attachments) and workspace.
	var del model.DeleteBotResult
	rpc.mustResult(t, "bots.delete", map[string]any{"id": alphaID}, &del)
	if !del.Deleted || del.ID != alphaID {
		t.Fatalf("delete = %+v", del)
	}
	if _, err := os.Stat(filepath.Join(f.dataDir, "bots", alphaID)); !os.IsNotExist(err) {
		t.Fatalf("bot dir not removed: %v", err)
	}
}
