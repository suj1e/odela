// Package cli 解析 odela 子命令并调用本地 daemon JSON-RPC。
package cli

import (
	"fmt"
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

// flagValue 读取 --name value / --name=value 形式的参数值。
func flagValue(args []string, i int, name string) (value string, next int, matched bool, err error) {
	arg := args[i]
	if arg == "--"+name {
		if i+1 >= len(args) {
			return "", i, true, fmt.Errorf("--%s 缺少值", name)
		}
		return args[i+1], i + 1, true, nil
	}
	if prefix := "--" + name + "="; strings.HasPrefix(arg, prefix) {
		return strings.TrimPrefix(arg, prefix), i, true, nil
	}
	return "", i, false, nil
}

type botsNewOptions struct {
	name   string
	color  string
	avatar string
}

func parseBotsNew(args []string) (botsNewOptions, error) {
	opts := botsNewOptions{}
	for i := 0; i < len(args); i++ {
		if v, next, ok, err := flagValue(args, i, "name"); ok {
			if err != nil {
				return opts, err
			}
			opts.name, i = v, next
			continue
		}
		if v, next, ok, err := flagValue(args, i, "color"); ok {
			if err != nil {
				return opts, err
			}
			opts.color, i = v, next
			continue
		}
		if v, next, ok, err := flagValue(args, i, "avatar"); ok {
			if err != nil {
				return opts, err
			}
			opts.avatar, i = v, next
			continue
		}
		return opts, fmt.Errorf("未知参数: %s", args[i])
	}
	return opts, nil
}

type botsEditOptions struct {
	bot      string
	name     string
	color    string
	avatar   string
	hasName  bool
	hasColor bool
	hasAvat  bool
}

func parseBotsEdit(args []string) (botsEditOptions, error) {
	opts := botsEditOptions{}
	for i := 0; i < len(args); i++ {
		if v, next, ok, err := flagValue(args, i, "name"); ok {
			if err != nil {
				return opts, err
			}
			opts.name, opts.hasName, i = v, true, next
			continue
		}
		if v, next, ok, err := flagValue(args, i, "color"); ok {
			if err != nil {
				return opts, err
			}
			opts.color, opts.hasColor, i = v, true, next
			continue
		}
		if v, next, ok, err := flagValue(args, i, "avatar"); ok {
			if err != nil {
				return opts, err
			}
			opts.avatar, opts.hasAvat, i = v, true, next
			continue
		}
		if strings.HasPrefix(args[i], "--") {
			return opts, fmt.Errorf("未知参数: %s", args[i])
		}
		if opts.bot != "" {
			return opts, fmt.Errorf("多余的参数: %s", args[i])
		}
		opts.bot = args[i]
	}
	if opts.bot == "" {
		return opts, fmt.Errorf("用法: odela bots edit <bot> [--name NAME] [--color COLOR] [--avatar AVATAR]")
	}
	if !opts.hasName && !opts.hasColor && !opts.hasAvat {
		return opts, fmt.Errorf("bots edit 至少需要 --name、--color 或 --avatar 之一")
	}
	return opts, nil
}

type botsSuggestOptions struct {
	color string
}

func parseBotsSuggest(args []string) (botsSuggestOptions, error) {
	opts := botsSuggestOptions{}
	for i := 0; i < len(args); i++ {
		if v, next, ok, err := flagValue(args, i, "color"); ok {
			if err != nil {
				return opts, err
			}
			opts.color, i = v, next
			continue
		}
		return opts, fmt.Errorf("未知参数: %s", args[i])
	}
	return opts, nil
}
