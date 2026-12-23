package mcp_test

import (
	"context"
	"io"
	"strings"
	"testing"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/suj1e/odela/apps/cli/internal/daemontest"
	"github.com/suj1e/odela/apps/cli/internal/mcp"
	"github.com/suj1e/odela/apps/cli/internal/rpc"
)

type mcpEnv struct {
	daemon *daemontest.FakeDaemon
	server *mcp.Server
}

func startMcpEnv(t *testing.T, defaultBotID string) *mcpEnv {
	t.Helper()
	daemon := daemontest.NewFakeDaemon()
	fake, err := daemontest.StartTemp(daemon.Handler())
	if err != nil {
		t.Fatalf("启动 fake daemon 失败: %v", err)
	}
	t.Cleanup(fake.Close)
	client := rpc.NewClient(fake.SocketPath(), "", false)
	return &mcpEnv{daemon: daemon, server: mcp.NewServer(client, defaultBotID)}
}

// connect 用官方 SDK client 通过 stdio NDJSON 流连到被测 server，避免测试手写协议栈。
func connect(t *testing.T, server *mcp.Server) (*sdk.ClientSession, context.Context) {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	serverInR, serverInW := io.Pipe()
	serverOutR, serverOutW := io.Pipe()
	go func() { _ = server.Serve(ctx, serverInR, serverOutW) }()
	client := sdk.NewClient(&sdk.Implementation{Name: "test-client", Version: "1.0.0"}, nil)
	session, err := client.Connect(ctx, &sdk.IOTransport{Reader: serverOutR, Writer: serverInW}, nil)
	if err != nil {
		cancel()
		t.Fatalf("连接 MCP server 失败: %v", err)
	}
	t.Cleanup(func() {
		_ = session.Close()
		cancel()
		_ = serverInW.Close()
	})
	return session, ctx
}

func callTool(t *testing.T, ctx context.Context, session *sdk.ClientSession, name string, args map[string]any) *sdk.CallToolResult {
	t.Helper()
	if args == nil {
		args = map[string]any{}
	}
	res, err := session.CallTool(ctx, &sdk.CallToolParams{Name: name, Arguments: args})
	if err != nil {
		t.Fatalf("调用工具 %s 失败: %v", name, err)
	}
	return res
}

func contentText(t *testing.T, res *sdk.CallToolResult) string {
	t.Helper()
	if len(res.Content) == 0 {
		t.Fatalf("工具结果没有 content")
	}
	text, ok := res.Content[0].(*sdk.TextContent)
	if !ok {
		t.Fatalf("工具结果 content[0] 不是文本: %T", res.Content[0])
	}
	return text.Text
}

func TestAllToolsAgainstFakeDaemon(t *testing.T) {
	env := startMcpEnv(t, "bot-1")
	session, ctx := connect(t, env.server)

	created := callTool(t, ctx, session, "create_bot", map[string]any{"name": "work", "color": "#ef5f5f"})
	if created.IsError || !strings.Contains(contentText(t, created), `"name":"work"`) {
		t.Fatalf("create_bot 结果不符: %+v", created)
	}
	if call, _ := env.daemon.LastCall("bots.create"); call.Params["color"] != "#ef5f5f" {
		t.Fatalf("create_bot 应传 color: %+v", call.Params)
	}

	listed := callTool(t, ctx, session, "list_bots", nil)
	if listed.IsError || !strings.Contains(contentText(t, listed), `"work"`) {
		t.Fatalf("list_bots 结果不符: %+v", listed)
	}

	got := callTool(t, ctx, session, "get_bot", map[string]any{"bot": "work"})
	if got.IsError {
		t.Fatalf("get_bot 失败: %s", contentText(t, got))
	}
	if call, _ := env.daemon.LastCall("bots.get"); call.Params["id"] != "work" {
		t.Fatalf("get_bot 参数不符: %+v", call.Params)
	}

	sentBot := callTool(t, ctx, session, "send_to_bot", map[string]any{"bot": "work", "text": "hello"})
	if sentBot.IsError || !strings.Contains(contentText(t, sentBot), `"delivered":true`) {
		t.Fatalf("send_to_bot 结果应含 delivered=true: %+v", sentBot)
	}
	if call, _ := env.daemon.LastCall("messages.sendToBot"); call.Params["botId"] != "work" || call.Params["text"] != "hello" {
		t.Fatalf("send_to_bot 参数不符: %+v", call.Params)
	}

	msgs := callTool(t, ctx, session, "get_messages", map[string]any{"bot": "work", "limit": 1})
	if msgs.IsError {
		t.Fatalf("get_messages 失败: %s", contentText(t, msgs))
	}
	if call, _ := env.daemon.LastCall("messages.list"); call.Params["botId"] != "work" || call.Params["limit"] != float64(1) {
		t.Fatalf("get_messages 参数不符: %+v", call.Params)
	}

	sentUser := callTool(t, ctx, session, "send_to_user", map[string]any{"text": "done"})
	if sentUser.IsError {
		t.Fatalf("send_to_user 失败: %s", contentText(t, sentUser))
	}
	if call, _ := env.daemon.LastCall("messages.sendToUser"); call.Params["botId"] != "bot-1" {
		t.Fatalf("send_to_user 应自动归属 bot-1: %+v", call.Params)
	}

	explicit := callTool(t, ctx, session, "send_to_user", map[string]any{"bot": "work", "text": "explicit"})
	if explicit.IsError {
		t.Fatalf("显式 bot send_to_user 失败: %s", contentText(t, explicit))
	}
	if call, _ := env.daemon.LastCall("messages.sendToUser"); call.Params["botId"] != "work" {
		t.Fatalf("显式 bot send_to_user 参数不符: %+v", call.Params)
	}

	asked := callTool(t, ctx, session, "ask_user", map[string]any{"question": "继续吗？", "options": []string{"是", "否"}})
	if asked.IsError || !strings.Contains(contentText(t, asked), `"answered":false`) {
		t.Fatalf("ask_user 结果应含 answered=false: %+v", asked)
	}
	if call, _ := env.daemon.LastCall("messages.askUser"); call.Params["botId"] != "bot-1" || call.Params["text"] != "继续吗？" {
		t.Fatalf("ask_user 参数不符: %+v", call.Params)
	}

	deleted := callTool(t, ctx, session, "delete_bot", map[string]any{"bot": "work"})
	if deleted.IsError {
		t.Fatalf("delete_bot 失败: %s", contentText(t, deleted))
	}
	deleteText := contentText(t, deleted)
	if !strings.Contains(deleteText, `"deleted":true`) || !strings.Contains(deleteText, `"id":"bot-1"`) {
		t.Fatalf("delete_bot 结果应含 deleted/id(真实 id): %s", deleteText)
	}
	if call, _ := env.daemon.LastCall("bots.delete"); call.Params["id"] != "work" {
		t.Fatalf("delete_bot 参数不符: %+v", call.Params)
	}
}

func TestBotIDEnvDefaultsForSenderTools(t *testing.T) {
	env := startMcpEnv(t, "bot-1")
	session, ctx := connect(t, env.server)
	if res := callTool(t, ctx, session, "create_bot", nil); res.IsError {
		t.Fatalf("create_bot 失败: %s", contentText(t, res))
	}

	msgs := callTool(t, ctx, session, "get_messages", nil)
	if msgs.IsError {
		t.Fatalf("get_messages 失败: %s", contentText(t, msgs))
	}
	if call, ok := env.daemon.LastCall("messages.list"); !ok || call.Params["botId"] != "bot-1" {
		t.Fatalf("get_messages 省略 bot 应按 ODELA_BOT_ID 自动归属 bot-1: %+v", call.Params)
	}
	if res := callTool(t, ctx, session, "send_to_user", map[string]any{"text": "auto"}); res.IsError {
		t.Fatalf("send_to_user 失败: %s", contentText(t, res))
	}
	if call, ok := env.daemon.LastCall("messages.sendToUser"); !ok || call.Params["botId"] != "bot-1" {
		t.Fatalf("send_to_user 应按 ODELA_BOT_ID 自动归属 bot-1: %+v", call.Params)
	}
	if res := callTool(t, ctx, session, "ask_user", map[string]any{"question": "q?"}); res.IsError {
		t.Fatalf("ask_user 失败: %s", contentText(t, res))
	}
	if call, ok := env.daemon.LastCall("messages.askUser"); !ok || call.Params["botId"] != "bot-1" {
		t.Fatalf("ask_user 应按 ODELA_BOT_ID 自动归属 bot-1: %+v", call.Params)
	}
}

func TestToolErrorsReturnIsError(t *testing.T) {
	env := startMcpEnv(t, "")
	session, ctx := connect(t, env.server)
	cases := []struct {
		name string
		args map[string]any
		want string
	}{
		{"send_to_user", map[string]any{"text": "no bot"}, "ODELA_BOT_ID"},
		{"ask_user", map[string]any{"question": "no bot?"}, "ODELA_BOT_ID"},
		{"get_messages", nil, "ODELA_BOT_ID"},
		{"send_to_bot", map[string]any{"bot": "work", "text": "   "}, "text"},
		{"send_to_bot", map[string]any{"bot": "work"}, "text"},
		{"get_bot", map[string]any{}, "bot"},
		{"get_messages", map[string]any{"bot": "work", "limit": 0}, "limit"},
		{"delete_bot", map[string]any{"bot": "missing"}, "bot not found"},
		{"delete_bot", map[string]any{"bot": "BAD!"}, "does not match"},
		{"ask_user", map[string]any{"bot": "work", "question": "q", "options": []string{"ok", ""}}, "options"},
	}
	for _, tc := range cases {
		res := callTool(t, ctx, session, tc.name, tc.args)
		if !res.IsError {
			t.Fatalf("%s(%v) 应返回 isError=true: %+v", tc.name, tc.args, res)
		}
		if text := contentText(t, res); !strings.Contains(text, tc.want) {
			t.Fatalf("%s 错误文本应包含 %q，得到 %q", tc.name, tc.want, text)
		}
	}
}

func TestUnknownToolIsProtocolError(t *testing.T) {
	env := startMcpEnv(t, "")
	session, ctx := connect(t, env.server)
	_, err := session.CallTool(ctx, &sdk.CallToolParams{Name: "unknown_tool", Arguments: map[string]any{}})
	if err == nil {
		t.Fatal("未知工具应返回 JSON-RPC 错误")
	}
	if !strings.Contains(err.Error(), "unknown tool") {
		t.Fatalf("未知工具错误文本不符: %v", err)
	}
}

func TestServeReturnsOnEOF(t *testing.T) {
	server := mcp.NewServer(rpc.NewClient("/tmp/does-not-matter.sock", "", false), "")
	if err := server.Serve(context.Background(), strings.NewReader(""), io.Discard); err != nil {
		t.Fatalf("空输入应正常结束: %v", err)
	}
}
