package cli

import (
	"fmt"
	"strconv"
	"strings"
)

type sendOptions struct {
	bot         string
	text        string
	attachments []string
}

func parseSend(args []string) (sendOptions, error) {
	opts := sendOptions{}
	hasText := false
	for i := 0; i < len(args); i++ {
		if v, next, ok, err := flagValue(args, i, "attach"); ok {
			if err != nil {
				return opts, err
			}
			if strings.TrimSpace(v) == "" {
				return opts, fmt.Errorf("--attach 路径不能为空")
			}
			opts.attachments = append(opts.attachments, v)
			i = next
			continue
		}
		if strings.HasPrefix(args[i], "--") {
			return opts, fmt.Errorf("未知参数: %s", args[i])
		}
		switch {
		case opts.bot == "":
			opts.bot = args[i]
		case !hasText:
			opts.text, hasText = args[i], true
		default:
			return opts, fmt.Errorf("多余的参数: %s", args[i])
		}
	}
	if opts.bot == "" {
		return opts, fmt.Errorf("用法: odela send <bot> [text] [--attach PATH]...")
	}
	if len(opts.attachments) > 10 {
		return opts, fmt.Errorf("最多支持 10 个附件，当前 %d 个", len(opts.attachments))
	}
	if strings.TrimSpace(opts.text) == "" && len(opts.attachments) == 0 {
		return opts, fmt.Errorf("用法: odela send <bot> <text> [--attach PATH]...")
	}
	return opts, nil
}

type readOptions struct {
	bot  string
	upTo string
}

func parseRead(args []string) (readOptions, error) {
	opts := readOptions{}
	for i := 0; i < len(args); i++ {
		if v, next, ok, err := flagValue(args, i, "up-to"); ok {
			if err != nil {
				return opts, err
			}
			opts.upTo, i = v, next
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
		return opts, fmt.Errorf("用法: odela read <bot> [--up-to MESSAGE_ID]")
	}
	return opts, nil
}

type searchOptions struct {
	query string
	bot   string
	limit int
}

func parseSearch(args []string) (searchOptions, error) {
	opts := searchOptions{}
	for i := 0; i < len(args); i++ {
		if v, next, ok, err := flagValue(args, i, "bot"); ok {
			if err != nil {
				return opts, err
			}
			opts.bot, i = v, next
			continue
		}
		if v, next, ok, err := flagValue(args, i, "limit"); ok {
			if err != nil {
				return opts, err
			}
			n, convErr := strconv.Atoi(v)
			if convErr != nil || n <= 0 {
				return opts, fmt.Errorf("--limit 需为正整数: %s", v)
			}
			opts.limit, i = n, next
			continue
		}
		if strings.HasPrefix(args[i], "--") {
			return opts, fmt.Errorf("未知参数: %s", args[i])
		}
		if opts.query != "" {
			return opts, fmt.Errorf("多余的参数: %s", args[i])
		}
		opts.query = args[i]
	}
	if strings.TrimSpace(opts.query) == "" {
		return opts, fmt.Errorf("用法: odela search <query> [--bot BOT] [--limit N]")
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
		if v, next, ok, err := flagValue(args, i, "after"); ok {
			if err != nil {
				return opts, err
			}
			opts.after, i = v, next
			continue
		}
		if v, next, ok, err := flagValue(args, i, "limit"); ok {
			if err != nil {
				return opts, err
			}
			n, convErr := strconv.Atoi(v)
			if convErr != nil || n <= 0 {
				return opts, fmt.Errorf("--limit 需为正整数: %s", v)
			}
			opts.limit, i = n, next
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
		return opts, fmt.Errorf("缺少 Bot 参数")
	}
	return opts, nil
}
