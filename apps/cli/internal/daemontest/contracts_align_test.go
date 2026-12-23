package daemontest

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

func m2CallResult(t *testing.T, handler Handler, method, params string) *RPCError {
	t.Helper()
	_, rpcErr := handler(Request{Method: method, Params: json.RawMessage(params)})
	return rpcErr
}

func mustJSON(t *testing.T, value any) string {
	t.Helper()
	raw, err := json.Marshal(value)
	if err != nil {
		t.Fatalf("编码 JSON 失败: %v", err)
	}
	return string(raw)
}

func TestMethodsAndParamsAlignWithContract(t *testing.T) {
	doc, root := readContractDoc(t)
	expected := map[string]map[string]bool{
		"config.get":          {},
		"bots.list":           {},
		"bots.get":            {"id": true},
		"bots.suggest":        {"color": false},
		"bots.create":         {"name": false, "color": false, "avatar": false},
		"bots.update":         {"id": true, "name": false, "color": false, "avatar": false},
		"bots.delete":         {"id": true},
		"messages.list":       {"botId": true, "after": false, "limit": false},
		"messages.sendToBot":  {"botId": true, "text": false, "attachments": false},
		"messages.sendToUser": {"botId": true, "text": false, "attachments": false},
		"messages.askUser":    {"botId": true, "text": true, "options": false, "attachments": false},
		"messages.answer":     {"botId": true, "messageId": true, "text": false, "attachments": false},
		"messages.markRead":   {"botId": true, "upToMessageId": false},
		"messages.context":    {"botId": true, "messageId": true, "limit": false},
		"search.query":        {"query": true, "botId": false, "limit": false},
		"attachments.import":  {"botId": true, "path": true},
		"attachments.read":    {"botId": true, "attachmentId": true, "offset": false, "limit": false},
		"attachments.discard": {"botId": true, "attachmentId": true},
		"events.subscribe":    {},
	}
	if len(doc.Methods) != len(expected) {
		t.Fatalf("openrpc.json 方法数=%d，应覆盖 %d 个契约方法", len(doc.Methods), len(expected))
	}
	for name, params := range expected {
		method := methodByName(t, doc, name)
		if len(method.Params) != len(params) {
			t.Fatalf("%s 参数数=%d，期望 %d", name, len(method.Params), len(params))
		}
		for _, param := range method.Params {
			required, ok := params[param.Name]
			if !ok || required != param.Required {
				t.Fatalf("%s 参数 %s required=%v 与契约不符", name, param.Name, param.Required)
			}
			if len(param.Schema) == 0 {
				t.Fatalf("%s 参数 %s 缺少 schema", name, param.Name)
			}
		}
		if len(method.Errors) == 0 {
			t.Fatalf("%s 缺少 errors 定义", name)
		}
	}
	var listParams = methodByName(t, doc, "messages.list").Params
	for _, param := range listParams {
		if param.Name != "limit" {
			continue
		}
		if param.Schema["minimum"] != float64(1) || param.Schema["maximum"] != float64(1000) {
			t.Fatalf("messages.list limit 约束=%v，应为 1..1000", param.Schema)
		}
	}
	eventSchema := doc.XEvents.Schema
	if file, ok := strings.CutPrefix(eventSchema, "urn:odela:contracts:schemas:"); ok {
		eventSchema = filepath.Join("schemas", file)
	}
	if doc.XEvents.Schema != "urn:odela:contracts:schemas:events.schema.json" || len(doc.XEvents.EventTypes) != 6 {
		t.Fatalf("x-odela-events 不完整: %+v", doc.XEvents)
	}
	if _, err := os.Stat(filepath.Join(root, eventSchema)); err != nil {
		t.Fatalf("x-odela-events schema 文件不存在: %v", err)
	}

	headings := map[string]bool{}
	for _, method := range doc.Methods {
		headings[method.Name] = true
	}
	fakeMethods := []string{
		"bots.list", "bots.get", "bots.suggest", "bots.create", "bots.update", "bots.delete", "config.get",
		"messages.list", "messages.sendToBot", "messages.sendToUser", "messages.askUser", "messages.answer",
		"messages.markRead", "messages.context", "search.query",
		"attachments.import", "attachments.read", "attachments.discard",
	}
	for _, method := range fakeMethods {
		if !headings[method] {
			t.Fatalf("契约缺少 fake daemon 实现的方法 %s", method)
		}
	}

	sourceDirs := []string{"../cli", "../mcp"}
	methodLiteral := regexp.MustCompile(`"(bots|messages|config|events)\.[a-zA-Z]+"`)
	found := map[string]bool{}
	for _, dir := range sourceDirs {
		entries, err := os.ReadDir(dir)
		if err != nil {
			t.Fatalf("读取目录 %s 失败: %v", dir, err)
		}
		for _, entry := range entries {
			name := entry.Name()
			if entry.IsDir() || !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
				continue
			}
			data, err := os.ReadFile(filepath.Join(dir, name))
			if err != nil {
				t.Fatalf("读取 %s 失败: %v", name, err)
			}
			for _, match := range methodLiteral.FindAllStringSubmatch(string(data), -1) {
				found[strings.Trim(match[0], `"`)] = true
			}
		}
	}
	for method := range found {
		if !headings[method] {
			t.Fatalf("CLI/MCP 使用了契约未定义的方法 %s", method)
		}
	}
}

func TestFakeResultFieldsAlignWithContract(t *testing.T) {
	doc, root := readContractDoc(t)
	fake := NewFakeDaemon()
	handler := fake.Handler()
	call := func(method, params string) map[string]any {
		t.Helper()
		result, rpcErr := handler(Request{Method: method, Params: json.RawMessage(params)})
		if rpcErr != nil {
			t.Fatalf("%s 失败: %+v", method, rpcErr)
		}
		raw, err := json.Marshal(result)
		if err != nil {
			t.Fatalf("编码 %s 结果失败: %v", method, err)
		}
		var out map[string]any
		if err := json.Unmarshal(raw, &out); err != nil {
			t.Fatalf("结果不是对象: %s", raw)
		}
		assertSchemaKeys(t, resultSchema(t, root, doc, method), out, method)
		return out
	}

	cfg := call("config.get", `{}`)
	if cfg["default_agent"] != "pi" || cfg["workspace_root"] == "" || cfg["data_dir"] == "" {
		t.Fatalf("config.get 字段不符: %+v", cfg)
	}

	suggest := call("bots.suggest", `{}`)
	for _, key := range []string{"name", "color", "workspace"} {
		if suggest[key] == "" {
			t.Fatalf("bots.suggest 缺字段 %s: %+v", key, suggest)
		}
	}

	created := call("bots.create", `{"name":"work"}`)
	bot := created["bot"].(map[string]any)
	if bot["status"] != nil {
		t.Fatalf("无报告状态应为 null（不能是 unknown）: %+v", bot["status"])
	}
	assertSchemaKeys(t, componentSchema(t, root, doc, "Bot"), bot, "Bot")

	send := call("messages.sendToBot", `{"botId":"work","text":"hi"}`)
	if delivered, ok := send["delivered"].(bool); !ok || !delivered {
		t.Fatalf("sendToBot 结果应含 delivered=true: %+v", send)
	}
	assertSchemaKeys(t, componentSchema(t, root, doc, "Message"), send["message"].(map[string]any), "Message")

	empty := call("messages.list", `{"botId":"work","after":"m_000000000000"}`)
	if list, ok := empty["messages"].([]any); !ok || len(list) != 0 {
		t.Fatalf("after 游标不存在应返回空数组: %+v", empty)
	}

	attPath := filepath.Join(t.TempDir(), "note.txt")
	if err := os.WriteFile(attPath, []byte("hello attachment"), 0o600); err != nil {
		t.Fatalf("写入测试附件失败: %v", err)
	}
	imported := call("attachments.import", `{"botId":"work","path":`+mustJSON(t, attPath)+`}`)
	attachment := imported["attachment"].(map[string]any)
	attachmentID := attachment["id"].(string)
	assertSchemaKeys(t, componentSchema(t, root, doc, "Attachment"), attachment, "Attachment")

	userMsg := call("messages.sendToUser", `{"botId":"work","text":"","attachments":[`+mustJSON(t, attachmentID)+`]}`)
	userMessage := userMsg["message"].(map[string]any)
	if userMessage["text"] != "" || len(userMessage["attachments"].([]any)) != 1 {
		t.Fatalf("纯附件消息应允许空 text 并带 attachments: %+v", userMessage)
	}
	assertSchemaKeys(t, componentSchema(t, root, doc, "Message"), userMessage, "Message")

	read := call("attachments.read", `{"botId":"work","attachmentId":`+mustJSON(t, attachmentID)+`}`)
	if read["size"] != float64(len("hello attachment")) || read["eof"] != true {
		t.Fatalf("attachments.read 结果不符: %+v", read)
	}

	asked := call("messages.askUser", `{"botId":"work","text":"which?"}`)
	questionID := asked["message"].(map[string]any)["id"].(string)
	answered := call("messages.answer", `{"botId":"work","messageId":`+mustJSON(t, questionID)+`,"text":"","attachments":[`+mustJSON(t, attachmentID)+`]}`)
	if answered["delivered"] != true {
		t.Fatalf("messages.answer 结果应含 delivered=true: %+v", answered)
	}
	assertSchemaKeys(t, componentSchema(t, root, doc, "Message"), answered["message"].(map[string]any), "Message answer")

	markRead := call("messages.markRead", `{"botId":"work"}`)
	if markRead["botId"] != "bot-1" {
		t.Fatalf("messages.markRead 应返回真实 botId: %+v", markRead)
	}

	ctxResult := call("messages.context", `{"botId":"work","messageId":`+mustJSON(t, questionID)+`}`)
	if len(ctxResult["messages"].([]any)) == 0 {
		t.Fatalf("messages.context 应返回窗口消息: %+v", ctxResult)
	}

	searchResult := call("search.query", `{"query":"hi"}`)
	if len(searchResult["messages"].([]any)) == 0 {
		t.Fatalf("search.query 应命中消息: %+v", searchResult)
	}

	inUse := m2CallResult(t, handler, "attachments.discard", `{"botId":"work","attachmentId":`+mustJSON(t, attachmentID)+`}`)
	if inUse == nil || inUse.Code != -32014 || inUse.Data["kind"] != "attachment_in_use" {
		t.Fatalf("在用附件 discard 应返回 -32014 attachment_in_use: %+v", inUse)
	}
	unusedPath := filepath.Join(t.TempDir(), "unused.json")
	if err := os.WriteFile(unusedPath, []byte(`{"ok":true}`), 0o600); err != nil {
		t.Fatalf("写入未使用附件失败: %v", err)
	}
	unusedImported := call("attachments.import", `{"botId":"work","path":`+mustJSON(t, unusedPath)+`}`)
	unusedID := unusedImported["attachment"].(map[string]any)["id"].(string)
	discarded := call("attachments.discard", `{"botId":"work","attachmentId":`+mustJSON(t, unusedID)+`}`)
	if discarded["discarded"] != true {
		t.Fatalf("未使用附件 discard 应返回 discarded=true: %+v", discarded)
	}

	updated := call("bots.update", `{"id":"work","name":"renamed","avatar":"blob-2"}`)
	updatedBot := updated["bot"].(map[string]any)
	if updatedBot["avatar"] != "blob-2" || updatedBot["id"] != "bot-1" {
		t.Fatalf("bots.update 应只改可改字段并返回完整 Bot: %+v", updatedBot)
	}
	assertSchemaKeys(t, componentSchema(t, root, doc, "Bot"), updatedBot, "Bot updated")

	call("bots.update", `{"id":"renamed","name":"work"}`)
	deleted := call("bots.delete", `{"id":"work"}`)
	if deleted["deleted"] != true || deleted["id"] != "bot-1" {
		t.Fatalf("bots.delete 结果应为 deleted/id(真实 id): %+v", deleted)
	}

	call("bots.create", `{"name":"alpha"}`)
	fake.SetFailSendToBot(true)
	failed := call("messages.sendToBot", `{"botId":"alpha","text":"hi"}`)
	if failed["delivered"] != false || failed["notice"] == nil {
		t.Fatalf("失败投递应 delivered=false 且带 notice: %+v", failed)
	}
	assertSchemaKeys(t, componentSchema(t, root, doc, "Message"), failed["notice"].(map[string]any), "Message notice")

	call("bots.create", `{"name":"odela"}`)
	listed := call("bots.list", `{}`)
	bots := listed["bots"].([]any)
	if len(bots) == 0 || bots[0].(map[string]any)["id"] != "odela" {
		t.Fatalf("bots.list 应把默认 Bot odela 排在最前: %+v", bots)
	}
	assertSchemaKeys(t, componentSchema(t, root, doc, "Bot"), bots[0].(map[string]any), "Bot")
}
