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
	bot, attachments, rpcErr := d.prepareMessage(params, true)
	if rpcErr != nil {
		return nil, rpcErr
	}
	msg, rpcErr := d.appendMessage(bot, "user", "text", str(params["text"]), nil, attachments)
	if rpcErr != nil {
		return nil, rpcErr
	}
	if !d.failSendToBot {
		return map[string]any{"message": msg, "delivered": true}, nil
	}
	notice, rpcErr := d.appendMessage(bot, "system", "text", "hc send failed: terminal unavailable", nil, nil)
	if rpcErr != nil {
		return nil, rpcErr
	}
	return map[string]any{"message": msg, "delivered": false, "notice": notice}, nil
}

func (d *FakeDaemon) sendMessage(params map[string]any, role, kind string, options []any) (any, *RPCError) {
	bot, attachments, rpcErr := d.prepareMessage(params, true)
	if rpcErr != nil {
		return nil, rpcErr
	}
	msg, rpcErr := d.appendMessage(bot, role, kind, str(params["text"]), options, attachments)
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
	if isBlank(str(params["text"])) {
		return nil, invalidParams("text is required")
	}
	return d.sendMessage(params, "bot", "question", options)
}

func (d *FakeDaemon) answer(params map[string]any) (any, *RPCError) {
	bot, rpcErr := d.resolveBotLocked(str(params["botId"]))
	if rpcErr != nil {
		return nil, rpcErr
	}
	messageID := str(params["messageId"])
	if messageID == "" {
		return nil, invalidParams("messageId is required")
	}
	msgs := d.messages[str(bot["id"])]
	questionIndex := -1
	for i, msg := range msgs {
		if str(msg["id"]) == messageID {
			questionIndex = i
			break
		}
	}
	if questionIndex < 0 {
		return nil, rpcError(-32002, "message_not_found", "message not found: "+messageID)
	}
	question := msgs[questionIndex]
	if str(question["kind"]) != "question" {
		return nil, rpcError(-32005, "not_a_question", "message is not a question: "+messageID)
	}
	if answered, _ := question["answered"].(bool); answered {
		return nil, rpcError(-32006, "question_answered", "question already answered: "+messageID)
	}
	attachments, rpcErr := d.validateAttachmentsLocked(params, str(bot["id"]))
	if rpcErr != nil {
		return nil, rpcErr
	}
	text := str(params["text"])
	if isBlank(text) && len(attachments) == 0 {
		return nil, invalidParams("text is required when attachments is empty")
	}
	question["answered"] = true
	msg, rpcErr := d.appendMessage(bot, "user", "text", text, nil, attachments)
	if rpcErr != nil {
		return nil, rpcErr
	}
	result := map[string]any{"question": question, "message": msg, "delivered": true}
	if d.failSendToBot {
		notice, noticeErr := d.appendMessage(bot, "system", "text", "hc send failed: terminal unavailable", nil, nil)
		if noticeErr != nil {
			return nil, noticeErr
		}
		result["delivered"] = false
		result["notice"] = notice
	}
	return result, nil
}

// prepareMessage 校验 bot、text 与 attachments 规则。
func (d *FakeDaemon) prepareMessage(params map[string]any, allowEmptyWithAttachments bool) (map[string]any, []any, *RPCError) {
	bot, rpcErr := d.resolveBotLocked(str(params["botId"]))
	if rpcErr != nil {
		return nil, nil, rpcErr
	}
	attachments, rpcErr := d.validateAttachmentsLocked(params, str(bot["id"]))
	if rpcErr != nil {
		return nil, nil, rpcErr
	}
	text := str(params["text"])
	if isBlank(text) {
		if !allowEmptyWithAttachments || len(attachments) == 0 {
			return nil, nil, invalidParams("text is required when attachments is empty")
		}
	}
	return bot, attachments, nil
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

func (d *FakeDaemon) appendMessage(bot map[string]any, role, kind, text string, options []any, attachments []any) (map[string]any, *RPCError) {
	d.seq++
	msg := map[string]any{
		"id":   fmt.Sprintf("m_%012x", d.seq),
		"ts":   fmt.Sprintf("2026-01-01T00:%02d:%02d.000Z", (d.seq/60)%60, d.seq%60),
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
	if len(attachments) > 0 {
		msg["attachments"] = attachments
	}
	botID := str(bot["id"])
	d.messages[botID] = append(d.messages[botID], msg)
	bot["last_message"] = msg
	if role == "bot" {
		bot["unread_count"] = intValue(bot["unread_count"]) + 1
	}
	return msg, nil
}
