package cli_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBotsEditAndAvatar(t *testing.T) {
	env := startEnv(t)
	t.Setenv("ODELA_SOCKET", env.sock)

	code, out, errOut := run(t, "bots", "new", "--name", "work", "--color", "#ef5f5f", "--avatar", "blob-2")
	if code != 0 {
		t.Fatalf("bots new 失败: %s", errOut)
	}
	created := parseJSON(t, out)
	if created["bot"].(map[string]any)["avatar"] != "blob-2" {
		t.Fatalf("bots new --avatar 应透传: %s", out)
	}
	call, _ := env.daemon.LastCall("bots.create")
	if call.Params["avatar"] != "blob-2" || call.Params["color"] != "#ef5f5f" {
		t.Fatalf("bots.create 参数不符: %+v", call.Params)
	}

	code, out, errOut = run(t, "bots", "edit", "work", "--name", "renamed", "--avatar", "blob-4")
	if code != 0 {
		t.Fatalf("bots edit 失败: %s", errOut)
	}
	edited := parseJSON(t, out)
	bot := edited["bot"].(map[string]any)
	if bot["name"] != "renamed" || bot["avatar"] != "blob-4" || bot["id"] != "bot-1" {
		t.Fatalf("bots.edit 结果不符: %s", out)
	}
	call, _ = env.daemon.LastCall("bots.update")
	if call.Params["id"] != "work" || call.Params["name"] != "renamed" || call.Params["avatar"] != "blob-4" {
		t.Fatalf("bots.update 参数不符: %+v", call.Params)
	}

	code, _, _ = run(t, "bots", "edit", "renamed")
	if code != 2 {
		t.Fatalf("bots edit 无修改字段应为用法错误，得到 %d", code)
	}
	code, _, errOut = run(t, "bots", "edit", "renamed", "--avatar", "blob-9")
	if code != 1 || !strings.Contains(errOut, "-32602") || !strings.Contains(errOut, "invalid_params") {
		t.Fatalf("非法 avatar 应清晰报错: code=%d stderr=%q", code, errOut)
	}

	run(t, "bots", "new", "--name", "other")
	code, _, errOut = run(t, "bots", "edit", "renamed", "--name", "other")
	if code != 1 || !strings.Contains(errOut, "invalid_params") {
		t.Fatalf("重名编辑应报 -32602 invalid_params: code=%d stderr=%q", code, errOut)
	}
}

func TestSendAttachments(t *testing.T) {
	env := startEnv(t)
	t.Setenv("ODELA_SOCKET", env.sock)
	run(t, "bots", "new", "--name", "work")

	dir := t.TempDir()
	notePath := filepath.Join(dir, "note.txt")
	if err := os.WriteFile(notePath, []byte("hello attachment"), 0o600); err != nil {
		t.Fatalf("写入附件失败: %v", err)
	}

	code, out, errOut := run(t, "send", "work", "see this", "--attach", notePath)
	if code != 0 {
		t.Fatalf("send --attach 失败: %s", errOut)
	}
	result := parseJSON(t, out)
	msg := result["message"].(map[string]any)
	attachments := msg["attachments"].([]any)
	if len(attachments) != 1 || attachments[0].(map[string]any)["name"] != "note.txt" {
		t.Fatalf("消息应含附件元数据: %s", out)
	}
	importCall, ok := env.daemon.LastCall("attachments.import")
	if !ok || importCall.Params["botId"] != "work" || importCall.Params["path"] != notePath {
		t.Fatalf("attachments.import 参数不符: %+v", importCall.Params)
	}
	sendCall, _ := env.daemon.LastCall("messages.sendToBot")
	ids, _ := sendCall.Params["attachments"].([]any)
	if len(ids) != 1 || sendCall.Params["text"] != "see this" {
		t.Fatalf("messages.sendToBot 参数不符: %+v", sendCall.Params)
	}

	// 纯附件：text 可省略。
	code, out, errOut = run(t, "send", "work", "--attach="+notePath)
	if code != 0 {
		t.Fatalf("纯附件 send 失败: %s", errOut)
	}
	result = parseJSON(t, out)
	msg = result["message"].(map[string]any)
	if msg["text"] != "" || len(msg["attachments"].([]any)) != 1 {
		t.Fatalf("纯附件消息应 text 为空且带 attachments: %s", out)
	}
	sendCall, _ = env.daemon.LastCall("messages.sendToBot")
	if sendCall.Params["text"] != "" {
		t.Fatalf("纯附件 sendToBot text 应为空串: %+v", sendCall.Params)
	}

	// 第二个附件导入失败时，已导入的第一个应尽力 discard 清理。
	otherPath := filepath.Join(dir, "other.txt")
	if err := os.WriteFile(otherPath, []byte("other"), 0o600); err != nil {
		t.Fatalf("写入附件失败: %v", err)
	}
	missingPath := filepath.Join(dir, "missing.txt")
	code, _, errOut = run(t, "send", "work", "x", "--attach", otherPath, "--attach", missingPath)
	if code != 1 || !strings.Contains(errOut, "-32015") || !strings.Contains(errOut, "attachment_invalid") {
		t.Fatalf("附件导入失败应清晰报错: code=%d stderr=%q", code, errOut)
	}
	discardCall, ok := env.daemon.LastCall("attachments.discard")
	if !ok || discardCall.Params["botId"] != "work" {
		t.Fatalf("导入失败应清理已导入附件: %+v", discardCall.Params)
	}

	many := make([]string, 0, 22)
	for i := 0; i < 11; i++ {
		many = append(many, "--attach", notePath)
	}
	args := append([]string{"send", "work", "x"}, many...)
	code, _, errOut = run(t, args...)
	if code != 2 || !strings.Contains(errOut, "10") {
		t.Fatalf("超过 10 个附件应为用法错误: code=%d stderr=%q", code, errOut)
	}
}

func TestReadAndSearchCommands(t *testing.T) {
	env := startEnv(t)
	t.Setenv("ODELA_SOCKET", env.sock)
	run(t, "bots", "new", "--name", "work")
	code, out, errOut := run(t, "send", "work", "hello search target")
	if code != 0 {
		t.Fatalf("send 失败: %s", errOut)
	}
	var sendResult sendResult
	if err := json.Unmarshal([]byte(out), &sendResult); err != nil {
		t.Fatalf("解析 send 输出失败: %v", err)
	}

	code, out, errOut = run(t, "read", "work", "--up-to", sendResult.Message.ID)
	if code != 0 {
		t.Fatalf("read 失败: %s", errOut)
	}
	if parseJSON(t, out)["botId"] != "bot-1" {
		t.Fatalf("read 应返回真实 botId: %s", out)
	}
	readCall, _ := env.daemon.LastCall("messages.markRead")
	if readCall.Params["botId"] != "work" || readCall.Params["upToMessageId"] != sendResult.Message.ID {
		t.Fatalf("messages.markRead 参数不符: %+v", readCall.Params)
	}

	code, _, _ = run(t, "read", "work")
	if code != 0 {
		t.Fatalf("read 省略 --up-to 失败")
	}
	readCall, _ = env.daemon.LastCall("messages.markRead")
	if _, has := readCall.Params["upToMessageId"]; has {
		t.Fatalf("省略 --up-to 不应传 upToMessageId: %+v", readCall.Params)
	}

	code, out, errOut = run(t, "search", "hello", "--bot", "work", "--limit", "5")
	if code != 0 {
		t.Fatalf("search 失败: %s", errOut)
	}
	if !strings.Contains(out, "hello search target") {
		t.Fatalf("search 应命中消息: %s", out)
	}
	searchCall, _ := env.daemon.LastCall("search.query")
	if searchCall.Params["query"] != "hello" || searchCall.Params["botId"] != "work" || searchCall.Params["limit"] != float64(5) {
		t.Fatalf("search.query 参数不符: %+v", searchCall.Params)
	}
	if code, _, _ = run(t, "search", "x", "--limit", "0"); code != 2 {
		t.Fatalf("search --limit 0 应为用法错误，得到 %d", code)
	}
}
