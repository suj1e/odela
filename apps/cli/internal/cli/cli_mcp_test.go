package cli_test

import (
	"context"
	"io"
	"strings"
	"testing"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/suj1e/odela/apps/cli/internal/cli"
)

// TestMcpSubcommand 验证 odela mcp 子命令经 stdio 完整协议工作，并按 ODELA_BOT_ID 自动归属。
func TestMcpSubcommand(t *testing.T) {
	env := startEnv(t)
	t.Setenv("ODELA_SOCKET", env.sock)
	t.Setenv("ODELA_BOT_ID", "bot-1")

	ctx, cancel := context.WithCancel(context.Background())
	stdinR, stdinW := io.Pipe()
	stdoutR, stdoutW := io.Pipe()
	codeCh := make(chan int, 1)
	go func() {
		codeCh <- cli.Run(ctx, []string{"mcp"}, stdinR, stdoutW, io.Discard)
	}()

	client := sdk.NewClient(&sdk.Implementation{Name: "test-client", Version: "1.0.0"}, nil)
	session, err := client.Connect(ctx, &sdk.IOTransport{Reader: stdoutR, Writer: stdinW}, nil)
	if err != nil {
		cancel()
		t.Fatalf("连接 odela mcp 失败: %v", err)
	}

	call := func(name string, args map[string]any) *sdk.CallToolResult {
		t.Helper()
		if args == nil {
			args = map[string]any{}
		}
		res, err := session.CallTool(ctx, &sdk.CallToolParams{Name: name, Arguments: args})
		if err != nil {
			t.Fatalf("调用 %s 失败: %v", name, err)
		}
		return res
	}
	textOf := func(res *sdk.CallToolResult) string {
		t.Helper()
		if res.IsError || len(res.Content) == 0 {
			t.Fatalf("工具结果异常: %+v", res)
		}
		text, ok := res.Content[0].(*sdk.TextContent)
		if !ok {
			t.Fatalf("工具结果不是文本: %T", res.Content[0])
		}
		return text.Text
	}

	if res := call("create_bot", map[string]any{"name": "work"}); res.IsError {
		t.Fatalf("create_bot 失败: %s", textOf(res))
	}
	if text := textOf(call("send_to_user", map[string]any{"text": "done"})); !strings.Contains(text, "done") {
		t.Fatalf("send_to_user 结果不符: %s", text)
	}
	if text := textOf(call("ask_user", map[string]any{"question": "继续吗？", "options": []string{"是", "否"}})); !strings.Contains(text, "question") {
		t.Fatalf("ask_user 结果不符: %s", text)
	}
	if text := textOf(call("get_messages", map[string]any{"bot": "work"})); !strings.Contains(text, "messages") {
		t.Fatalf("get_messages 结果不符: %s", text)
	}

	if call, ok := env.daemon.LastCall("messages.sendToUser"); !ok || call.Params["botId"] != "bot-1" {
		t.Fatalf("send_to_user 应按 ODELA_BOT_ID 自动归属: %+v", call.Params)
	}
	if call, ok := env.daemon.LastCall("messages.askUser"); !ok || call.Params["botId"] != "bot-1" {
		t.Fatalf("ask_user 应按 ODELA_BOT_ID 自动归属: %+v", call.Params)
	}

	_ = session.Close()
	_ = stdinW.Close()
	if code := <-codeCh; code != 0 {
		t.Fatalf("odela mcp 退出码 %d", code)
	}
	cancel()
}
