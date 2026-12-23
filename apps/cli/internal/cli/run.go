package cli

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"

	"github.com/suj1e/odela/apps/cli/internal/attach"
	"github.com/suj1e/odela/apps/cli/internal/mcp"
	"github.com/suj1e/odela/apps/cli/internal/rpc"
	appVersion "github.com/suj1e/odela/apps/cli/internal/version"
)

const usageText = `odela — odela 本地 CLI / MCP

用法:
  odela --version
  odela [--socket PATH] [--data-dir DIR] bots ls
  odela [--socket PATH] [--data-dir DIR] bots new [--name NAME] [--color COLOR] [--avatar AVATAR]
  odela [--socket PATH] [--data-dir DIR] bots edit <bot> [--name NAME] [--color COLOR] [--avatar AVATAR]
  odela [--socket PATH] [--data-dir DIR] bots suggest [--color COLOR]
  odela [--socket PATH] [--data-dir DIR] bots rm <bot>
  odela [--socket PATH] [--data-dir DIR] send <bot> [text] [--attach PATH]...
  odela [--socket PATH] [--data-dir DIR] messages <bot> [--after ID] [--limit N]
  odela [--socket PATH] [--data-dir DIR] read <bot> [--up-to MESSAGE_ID]
  odela [--socket PATH] [--data-dir DIR] search <query> [--bot BOT] [--limit N]
  odela [--socket PATH] [--data-dir DIR] config
  odela [--socket PATH] [--data-dir DIR] mcp

环境变量:
  ODELA_SOCKET   覆盖本地 socket 地址（优先于默认值，低于 --socket）
  ODELA_HOME     覆盖数据目录（默认 ~/.odela，低于 --data-dir）
  ODELA_BOT_ID   Bot 侧调用 CLI/MCP 时自动归属的 Bot id
`

// Run 执行一次 CLI 调用并返回进程退出码：0 成功、1 daemon/运行错误、2 用法错误。
func Run(ctx context.Context, args []string, stdin io.Reader, stdout, stderr io.Writer) int {
	opts, err := extractGlobalOptions(args)
	if err != nil {
		fmt.Fprintln(stderr, "错误:", err)
		return 2
	}
	if opts.version {
		fmt.Fprintln(stdout, "odela", appVersion.Version)
		return 0
	}
	if len(opts.args) == 0 {
		if opts.help {
			fmt.Fprint(stdout, usageText)
			return 0
		}
		fmt.Fprint(stderr, usageText)
		return 2
	}
	if opts.help || opts.args[0] == "help" {
		fmt.Fprint(stdout, usageText)
		return 0
	}

	socketPath, err := rpc.ResolveSocket(opts.socket, opts.dataDir)
	if err != nil {
		fmt.Fprintln(stderr, "错误: 无法确定 socket 路径:", err)
		return 1
	}
	dataDir, err := rpc.ResolveHome(opts.dataDir)
	if err != nil {
		fmt.Fprintln(stderr, "错误: 无法确定数据目录:", err)
		return 1
	}
	client := rpc.NewClient(socketPath, dataDir, true)

	code, err := dispatch(ctx, opts.args, client, stdin, stdout)
	if err != nil {
		fmt.Fprintln(stderr, "错误:", err)
		return code
	}
	return 0
}

func dispatch(ctx context.Context, args []string, client *rpc.Client, stdin io.Reader, stdout io.Writer) (int, error) {
	switch args[0] {
	case "bots":
		return runBots(ctx, args[1:], client, stdout)
	case "send":
		return runSend(ctx, args[1:], client, stdout)
	case "messages":
		return runMessages(ctx, args[1:], client, stdout)
	case "read":
		return runRead(ctx, args[1:], client, stdout)
	case "search":
		return runSearch(ctx, args[1:], client, stdout)
	case "config":
		if len(args) > 1 {
			return 2, fmt.Errorf("config 不接受额外参数")
		}
		return callAndPrint(ctx, client, "config.get", map[string]any{}, stdout)
	case "mcp":
		if len(args) > 1 {
			return 2, fmt.Errorf("mcp 不接受额外参数: %v", args[1:])
		}
		server := mcp.NewServer(client, envBotID())
		if err := server.Serve(ctx, stdin, stdout); err != nil {
			if errors.Is(err, context.Canceled) {
				return 0, nil
			}
			return 1, err
		}
		return 0, nil
	default:
		return 2, fmt.Errorf("未知子命令: %s（运行 odela --help 查看用法）", args[0])
	}
}

func runBots(ctx context.Context, args []string, client *rpc.Client, stdout io.Writer) (int, error) {
	if len(args) == 0 {
		return 2, fmt.Errorf("bots 需要子命令: ls、new、suggest 或 rm")
	}
	switch args[0] {
	case "ls":
		if len(args) > 1 {
			return 2, fmt.Errorf("bots ls 不接受额外参数")
		}
		return callAndPrint(ctx, client, "bots.list", map[string]any{}, stdout)
	case "new":
		opts, err := parseBotsNew(args[1:])
		if err != nil {
			return 2, err
		}
		params := map[string]any{}
		if opts.name != "" {
			params["name"] = opts.name
		}
		if opts.color != "" {
			params["color"] = opts.color
		}
		if opts.avatar != "" {
			params["avatar"] = opts.avatar
		}
		return callAndPrint(ctx, client, "bots.create", params, stdout)
	case "edit":
		opts, err := parseBotsEdit(args[1:])
		if err != nil {
			return 2, err
		}
		params := map[string]any{"id": opts.bot}
		if opts.hasName {
			params["name"] = opts.name
		}
		if opts.hasColor {
			params["color"] = opts.color
		}
		if opts.hasAvat {
			params["avatar"] = opts.avatar
		}
		return callAndPrint(ctx, client, "bots.update", params, stdout)
	case "suggest":
		opts, err := parseBotsSuggest(args[1:])
		if err != nil {
			return 2, err
		}
		params := map[string]any{}
		if opts.color != "" {
			params["color"] = opts.color
		}
		return callAndPrint(ctx, client, "bots.suggest", params, stdout)
	case "rm":
		if len(args) != 2 {
			return 2, fmt.Errorf("用法: odela bots rm <bot>")
		}
		return callAndPrint(ctx, client, "bots.delete", map[string]any{"id": args[1]}, stdout)
	default:
		return 2, fmt.Errorf("未知 bots 子命令: %s", args[0])
	}
}

func runSend(ctx context.Context, args []string, client *rpc.Client, stdout io.Writer) (int, error) {
	opts, err := parseSend(args)
	if err != nil {
		return 2, err
	}
	ids, cleanup, err := attach.ImportPaths(ctx, client, opts.bot, opts.attachments)
	if err != nil {
		return 1, err
	}
	params := map[string]any{"botId": opts.bot, "text": opts.text}
	if len(ids) > 0 {
		params["attachments"] = ids
	}
	code, err := callAndPrint(ctx, client, "messages.sendToBot", params, stdout)
	if err != nil && len(ids) > 0 {
		cleanup()
	}
	return code, err
}

func runRead(ctx context.Context, args []string, client *rpc.Client, stdout io.Writer) (int, error) {
	opts, err := parseRead(args)
	if err != nil {
		return 2, err
	}
	params := map[string]any{"botId": opts.bot}
	if opts.upTo != "" {
		params["upToMessageId"] = opts.upTo
	}
	return callAndPrint(ctx, client, "messages.markRead", params, stdout)
}

func runSearch(ctx context.Context, args []string, client *rpc.Client, stdout io.Writer) (int, error) {
	opts, err := parseSearch(args)
	if err != nil {
		return 2, err
	}
	params := map[string]any{"query": opts.query}
	if opts.bot != "" {
		params["botId"] = opts.bot
	}
	if opts.limit > 0 {
		params["limit"] = opts.limit
	}
	return callAndPrint(ctx, client, "search.query", params, stdout)
}

func runMessages(ctx context.Context, args []string, client *rpc.Client, stdout io.Writer) (int, error) {
	opts, err := parseMessages(args)
	if err != nil {
		return 2, err
	}
	params := map[string]any{"botId": opts.bot}
	if opts.after != "" {
		params["after"] = opts.after
	}
	if opts.limit > 0 {
		params["limit"] = opts.limit
	}
	return callAndPrint(ctx, client, "messages.list", params, stdout)
}

func callAndPrint(ctx context.Context, client *rpc.Client, method string, params any, stdout io.Writer) (int, error) {
	var result json.RawMessage
	if err := client.Call(ctx, method, params, &result); err != nil {
		return 1, err
	}
	if len(result) == 0 {
		result = json.RawMessage("{}")
	}
	formatted, err := prettyJSON(result)
	if err != nil {
		return 1, err
	}
	fmt.Fprintln(stdout, formatted)
	return 0, nil
}

func prettyJSON(raw json.RawMessage) (string, error) {
	var generic any
	if err := json.Unmarshal(raw, &generic); err != nil {
		return "", fmt.Errorf("解析 daemon 结果失败: %w", err)
	}
	out, err := json.MarshalIndent(generic, "", "  ")
	if err != nil {
		return "", fmt.Errorf("格式化输出失败: %w", err)
	}
	return string(out), nil
}

func envBotID() string {
	return os.Getenv("ODELA_BOT_ID")
}
