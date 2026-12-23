package mcp_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestAttachmentAndAvatarTools(t *testing.T) {
	env := startMcpEnv(t, "bot-1")
	session, ctx := connect(t, env.server)

	created := callTool(t, ctx, session, "create_bot", map[string]any{"name": "work", "avatar": "blob-3"})
	if created.IsError || !strings.Contains(contentText(t, created), `"avatar":"blob-3"`) {
		t.Fatalf("create_bot avatar 结果不符: %+v", created)
	}
	if call, _ := env.daemon.LastCall("bots.create"); call.Params["avatar"] != "blob-3" {
		t.Fatalf("create_bot 应透传 avatar: %+v", call.Params)
	}

	dir := t.TempDir()
	notePath := filepath.Join(dir, "note.txt")
	if err := os.WriteFile(notePath, []byte("hello from bot"), 0o600); err != nil {
		t.Fatalf("写入附件失败: %v", err)
	}

	// send_to_user：纯附件（text 为空）+ ODELA_BOT_ID 自动归属。
	res := callTool(t, ctx, session, "send_to_user", map[string]any{
		"text":        "",
		"attachments": []string{notePath},
	})
	if res.IsError {
		t.Fatalf("send_to_user 附件失败: %s", contentText(t, res))
	}
	text := contentText(t, res)
	if !strings.Contains(text, `"attachments"`) || !strings.Contains(text, `"name":"note.txt"`) {
		t.Fatalf("send_to_user 结果应含附件元数据: %s", text)
	}
	importCall, ok := env.daemon.LastCall("attachments.import")
	if !ok || importCall.Params["botId"] != "bot-1" || importCall.Params["path"] != notePath {
		t.Fatalf("attachments.import 参数不符: %+v", importCall.Params)
	}
	sendCall, _ := env.daemon.LastCall("messages.sendToUser")
	ids, _ := sendCall.Params["attachments"].([]any)
	if len(ids) != 1 || sendCall.Params["text"] != "" || sendCall.Params["botId"] != "bot-1" {
		t.Fatalf("messages.sendToUser 参数不符: %+v", sendCall.Params)
	}

	// ask_user 带附件：question 仍必填。
	asked := callTool(t, ctx, session, "ask_user", map[string]any{
		"question":    "看看附件？",
		"attachments": []string{notePath},
	})
	if asked.IsError {
		t.Fatalf("ask_user 附件失败: %s", contentText(t, asked))
	}
	askCall, _ := env.daemon.LastCall("messages.askUser")
	askIDs, _ := askCall.Params["attachments"].([]any)
	if len(askIDs) != 1 || askCall.Params["text"] != "看看附件？" || askCall.Params["botId"] != "bot-1" {
		t.Fatalf("messages.askUser 参数不符: %+v", askCall.Params)
	}

	// 无附件时 text 仍不能为空。
	empty := callTool(t, ctx, session, "send_to_user", map[string]any{"text": ""})
	if !empty.IsError || !strings.Contains(contentText(t, empty), "text") {
		t.Fatalf("无附件空 text 应 isError: %+v", empty)
	}

	// 附件路径非法/不存在：import 错误映射为 isError。
	missing := filepath.Join(dir, "missing.txt")
	failed := callTool(t, ctx, session, "send_to_user", map[string]any{
		"text":        "bad",
		"attachments": []string{missing},
	})
	if !failed.IsError || !strings.Contains(contentText(t, failed), "attachment_invalid") {
		t.Fatalf("缺失附件应返回 isError(attachment_invalid): %+v", failed)
	}
}
