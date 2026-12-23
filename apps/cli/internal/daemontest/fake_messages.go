package daemontest

import (
	"fmt"
	"math"
	"strings"
)

func (d *FakeDaemon) listMessages(params map[string]any) (any, *RPCError) {
	limit := 200
	if rawLimit, ok := params["limit"]; ok {
		f, isFloat := rawLimit.(float64)
		if !isFloat || f != math.Trunc(f) || f < 1 || f > 1000 {
			return nil, invalidParams("limit must be between 1 and 1000")
		}
		limit = int(f)
	}
	bot, rpcErr := d.resolveBotLocked(str(params["botId"]))
	if rpcErr != nil {
		return nil, rpcErr
	}
	all := d.messages[str(bot["id"])]
	selected := selectMessages(all, str(params["after"]), limit)
	out := make([]any, len(selected))
	for i, msg := range selected {
		out[i] = msg
	}
	return map[string]any{"messages": out}, nil
}

// selectMessages 复刻契约语义：after 不存在返回空数组；省略 after 取尾部 limit 条。
func selectMessages(msgs []map[string]any, after string, limit int) []map[string]any {
	if after != "" {
		index := -1
		for i, msg := range msgs {
			if str(msg["id"]) == after {
				index = i
				break
			}
		}
		if index < 0 {
			return nil
		}
		rest := msgs[index+1:]
		if len(rest) > limit {
			rest = rest[:limit]
		}
		return rest
	}
	if len(msgs) > limit {
		return msgs[len(msgs)-limit:]
	}
	return msgs
}

func (d *FakeDaemon) sendToBot(params map[string]any) (any, *RPCError) {
	bot, rpcErr := d.requireBotAndText(params)
	if rpcErr != nil {
		return nil, rpcErr
	}
	msg, rpcErr := d.appendMessage(bot, "user", "text", str(params["text"]), nil)
	if rpcErr != nil {
		return nil, rpcErr
	}
	if !d.failSendToBot {
		return map[string]any{"message": msg, "delivered": true}, nil
	}
	notice, rpcErr := d.appendMessage(bot, "system", "text", "hc send failed: terminal unavailable", nil)
	if rpcErr != nil {
		return nil, rpcErr
	}
	return map[string]any{"message": msg, "delivered": false, "notice": notice}, nil
}

func (d *FakeDaemon) sendMessage(params map[string]any, role, kind string, options []any) (any, *RPCError) {
	bot, rpcErr := d.requireBotAndText(params)
	if rpcErr != nil {
		return nil, rpcErr
	}
	msg, rpcErr := d.appendMessage(bot, role, kind, str(params["text"]), options)
	if rpcErr != nil {
		return nil, rpcErr
	}
	return map[string]any{"message": msg}, nil
}

func (d *FakeDaemon) askUser(params map[string]any) (any, *RPCError) {
	options, rpcErr := parseOptions(params)
	if rpcErr != nil {
		return nil, rpcErr
	}
	return d.sendMessage(params, "bot", "question", options)
}

func parseOptions(params map[string]any) ([]any, *RPCError) {
	raw, exists := params["options"]
	if !exists || raw == nil {
		return nil, nil
	}
	list, ok := raw.([]any)
	if !ok {
		return nil, invalidParams("options must be an array")
	}
	if len(list) > 20 {
		return nil, invalidParams("options: at most 20 items")
	}
	for _, item := range list {
		text, isString := item.(string)
		if !isString || strings.TrimSpace(text) == "" {
			return nil, invalidParams("options: items must be non-empty")
		}
	}
	return list, nil
}

func (d *FakeDaemon) requireBotAndText(params map[string]any) (map[string]any, *RPCError) {
	bot, rpcErr := d.resolveBotLocked(str(params["botId"]))
	if rpcErr != nil {
		return nil, rpcErr
	}
	if isBlank(str(params["text"])) {
		return nil, invalidParams("text is required")
	}
	return bot, nil
}

func (d *FakeDaemon) appendMessage(bot map[string]any, role, kind, text string, options []any) (map[string]any, *RPCError) {
	d.seq++
	msg := map[string]any{
		"id":   fmt.Sprintf("msg-%d", d.seq),
		"ts":   "2026-01-01T00:00:00.000Z",
		"role": role,
		"kind": kind,
		"text": text,
	}
	if kind == "question" {
		msg["answered"] = false
		if options != nil {
			msg["options"] = options
		}
	}
	botID := str(bot["id"])
	d.messages[botID] = append(d.messages[botID], msg)
	bot["last_message"] = msg
	return msg, nil
}
