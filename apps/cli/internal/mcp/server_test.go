package mcp_test

import (
	"testing"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/suj1e/odela/apps/cli/internal/mcp"
	"github.com/suj1e/odela/apps/cli/internal/rpc"
	appVersion "github.com/suj1e/odela/apps/cli/internal/version"
)

func TestInitializePingAndToolsList(t *testing.T) {
	server := mcp.NewServer(rpc.NewClient("/tmp/does-not-matter.sock", "", false), "")
	session, ctx := connect(t, server)

	initResult := session.InitializeResult()
	if initResult == nil {
		t.Fatal("initialize 结果为空")
	}
	versionSupported := false
	for _, v := range sdk.SupportedProtocolVersions() {
		if initResult.ProtocolVersion == v {
			versionSupported = true
		}
	}
	if !versionSupported {
		t.Fatalf("协商协议版本不在 SDK 支持列表: %q", initResult.ProtocolVersion)
	}
	if initResult.ServerInfo.Name != "odela" || initResult.ServerInfo.Version != appVersion.Version {
		t.Fatalf("serverInfo 应与 internal/version 同源: %+v", initResult.ServerInfo)
	}
	if initResult.Capabilities.Tools == nil {
		t.Fatalf("应声明 tools capability: %+v", initResult.Capabilities)
	}

	toolsResult, err := session.ListTools(ctx, nil)
	if err != nil {
		t.Fatalf("tools/list 失败: %v", err)
	}
	if len(toolsResult.Tools) != 8 {
		t.Fatalf("期望 8 个工具，得到 %d", len(toolsResult.Tools))
	}
	byName := map[string]map[string]any{}
	for _, tool := range toolsResult.Tools {
		raw, ok := tool.InputSchema.(map[string]any)
		if !ok {
			t.Fatalf("工具 %s 的 inputSchema 不是对象: %T", tool.Name, tool.InputSchema)
		}
		byName[tool.Name] = raw
	}
	for _, name := range []string{
		"list_bots", "get_bot", "create_bot", "delete_bot",
		"get_messages", "send_to_bot", "send_to_user", "ask_user",
	} {
		if _, ok := byName[name]; !ok {
			t.Fatalf("缺少工具 %s", name)
		}
	}
	requiredOf := func(name string) []any {
		required, _ := byName[name]["required"].([]any)
		return required
	}
	if got := requiredOf("send_to_user"); len(got) != 0 {
		t.Fatalf("send_to_user 的 text 可为空（有附件时），不应 required: %v", got)
	}
	if got := requiredOf("ask_user"); len(got) != 1 || got[0] != "question" {
		t.Fatalf("ask_user required 应为 [question]: %v", got)
	}
	if got := requiredOf("get_messages"); len(got) != 0 {
		t.Fatalf("get_messages 的 bot 可为缺省（ODELA_BOT_ID），不应 required: %v", got)
	}
	if got := requiredOf("send_to_bot"); len(got) != 1 || got[0] != "bot" {
		t.Fatalf("send_to_bot required 应为 [bot]（text 可空以对齐 canonical）: %v", got)
	}
	propsOf := func(name string) map[string]any {
		props, _ := byName[name]["properties"].(map[string]any)
		return props
	}
	for _, key := range []string{"bot", "after", "limit"} {
		if _, ok := propsOf("get_messages")[key]; !ok {
			t.Fatalf("get_messages schema 缺少属性 %s", key)
		}
	}
	for _, key := range []string{"question", "options", "bot", "attachments"} {
		if _, ok := propsOf("ask_user")[key]; !ok {
			t.Fatalf("ask_user schema 缺少属性 %s", key)
		}
	}
	if _, ok := propsOf("send_to_user")["attachments"]; !ok {
		t.Fatal("send_to_user schema 缺少 attachments 属性")
	}
	if _, ok := propsOf("create_bot")["avatar"]; !ok {
		t.Fatal("create_bot schema 缺少 avatar 属性")
	}
	if _, ok := propsOf("send_to_bot")["attachments"]; ok {
		t.Fatal("send_to_bot 本轮不应对 MCP 暴露 attachments")
	}
}
