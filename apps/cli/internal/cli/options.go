// Package cli 解析 odela 子命令并调用本地 daemon JSON-RPC。
package cli

import (
	"fmt"
	"strconv"
	"strings"
)

type globalOptions struct {
	socket  string
	dataDir string
	help    bool
	version bool
	args    []string
}

// extractGlobalOptions 从任意位置提取 --socket/--data-dir，并识别 --help/-h 与 --version。
func extractGlobalOptions(args []string) (globalOptions, error) {
	opts := globalOptions{}
	for i := 0; i < len(args); i++ {
		arg := args[i]
		switch {
		case arg == "--socket":
			if i+1 >= len(args) {
				return opts, fmt.Errorf("--socket 缺少路径参数")
			}
			opts.socket = args[i+1]
			i++
		case strings.HasPrefix(arg, "--socket="):
			opts.socket = strings.TrimPrefix(arg, "--socket=")
		case arg == "--data-dir":
			if i+1 >= len(args) {
				return opts, fmt.Errorf("--data-dir 缺少目录参数")
			}
			opts.dataDir = args[i+1]
			i++
		case strings.HasPrefix(arg, "--data-dir="):
			opts.dataDir = strings.TrimPrefix(arg, "--data-dir=")
		case arg == "--help" || arg == "-h":
			opts.help = true
		case arg == "--version" || arg == "-v":
			opts.version = true
		default:
			opts.args = append(opts.args, arg)
		}
	}
	return opts, nil
}

type botsNewOptions struct {
	name string
}

func parseBotsNew(args []string) (botsNewOptions, error) {
	opts := botsNewOptions{}
	for i := 0; i < len(args); i++ {
		switch {
		case args[i] == "--name":
			if i+1 >= len(args) {
				return opts, fmt.Errorf("--name 缺少值")
			}
			opts.name = args[i+1]
			i++
		case strings.HasPrefix(args[i], "--name="):
			opts.name = strings.TrimPrefix(args[i], "--name=")
		default:
			return opts, fmt.Errorf("未知参数: %s", args[i])
		}
	}
	return opts, nil
}

type botsSuggestOptions struct {
	color string
}

func parseBotsSuggest(args []string) (botsSuggestOptions, error) {
	opts := botsSuggestOptions{}
	for i := 0; i < len(args); i++ {
		switch {
		case args[i] == "--color":
			if i+1 >= len(args) {
				return opts, fmt.Errorf("--color 缺少颜色值")
			}
			opts.color = args[i+1]
			i++
		case strings.HasPrefix(args[i], "--color="):
			opts.color = strings.TrimPrefix(args[i], "--color=")
		default:
			return opts, fmt.Errorf("未知参数: %s", args[i])
		}
	}
	return opts, nil
}

type messagesOptions struct {
	bot   string
	after string
	limit int
}

func parseMessages(args []string) (messagesOptions, error) {
	opts := messagesOptions{}
	for i := 0; i < len(args); i++ {
		switch {
		case args[i] == "--after":
			if i+1 >= len(args) {
				return opts, fmt.Errorf("--after 缺少消息 id")
			}
			opts.after = args[i+1]
			i++
		case strings.HasPrefix(args[i], "--after="):
			opts.after = strings.TrimPrefix(args[i], "--after=")
		case args[i] == "--limit":
			if i+1 >= len(args) {
				return opts, fmt.Errorf("--limit 缺少数值")
			}
			n, err := strconv.Atoi(args[i+1])
			if err != nil || n <= 0 {
				return opts, fmt.Errorf("--limit 需为正整数: %s", args[i+1])
			}
			opts.limit = n
			i++
		case strings.HasPrefix(args[i], "--limit="):
			raw := strings.TrimPrefix(args[i], "--limit=")
			n, err := strconv.Atoi(raw)
			if err != nil || n <= 0 {
				return opts, fmt.Errorf("--limit 需为正整数: %s", raw)
			}
			opts.limit = n
		default:
			if opts.bot != "" {
				return opts, fmt.Errorf("多余的参数: %s", args[i])
			}
			opts.bot = args[i]
		}
	}
	if opts.bot == "" {
		return opts, fmt.Errorf("缺少 Bot 参数")
	}
	return opts, nil
}
