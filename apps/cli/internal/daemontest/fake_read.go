package daemontest

import (
	"math"
	"strings"
)

func (d *FakeDaemon) markRead(params map[string]any) (any, *RPCError) {
	bot, rpcErr := d.resolveBotLocked(str(params["botId"]))
	if rpcErr != nil {
		return nil, rpcErr
	}
	msgs := d.messages[str(bot["id"])]
	targetID := ""
	rawUpTo, hasUpTo := params["upToMessageId"]
	if hasUpTo {
		if rawUpTo == nil {
			hasUpTo = false
		} else {
			targetID = str(rawUpTo)
			if strings.TrimSpace(targetID) == "" {
				return nil, invalidParams("upToMessageId must be non-empty")
			}
		}
	}
	if !hasUpTo {
		if len(msgs) == 0 {
			return map[string]any{
				"botId":                str(bot["id"]),
				"last_read_message_id": bot["last_read_message_id"],
				"unread_count":         intValue(bot["unread_count"]),
			}, nil
		}
		targetID = str(msgs[len(msgs)-1]["id"])
	}
	targetIndex := -1
	for i, msg := range msgs {
		if str(msg["id"]) == targetID {
			targetIndex = i
			break
		}
	}
	if targetIndex < 0 {
		return nil, rpcError(-32002, "message_not_found", "message not found: "+targetID)
	}
	currentID := str(bot["last_read_message_id"])
	currentIndex := -1
	if currentID != "" {
		for i, msg := range msgs {
			if str(msg["id"]) == currentID {
				currentIndex = i
				break
			}
		}
	}
	if targetIndex > currentIndex {
		bot["last_read_message_id"] = targetID
		unread := 0
		for _, msg := range msgs[targetIndex+1:] {
			if str(msg["role"]) == "bot" {
				unread++
			}
		}
		bot["unread_count"] = unread
	}
	var lastRead any = bot["last_read_message_id"]
	return map[string]any{
		"botId":                str(bot["id"]),
		"last_read_message_id": lastRead,
		"unread_count":         intValue(bot["unread_count"]),
	}, nil
}

func (d *FakeDaemon) context(params map[string]any) (any, *RPCError) {
	bot, rpcErr := d.resolveBotLocked(str(params["botId"]))
	if rpcErr != nil {
		return nil, rpcErr
	}
	messageID := str(params["messageId"])
	if messageID == "" {
		return nil, invalidParams("messageId is required")
	}
	limit := 100
	if rawLimit, ok := params["limit"]; ok {
		f, isFloat := rawLimit.(float64)
		if !isFloat || f != math.Trunc(f) || f < 1 || f > 200 {
			return nil, invalidParams("limit must be between 1 and 200")
		}
		limit = int(f)
	}
	msgs := d.messages[str(bot["id"])]
	index := -1
	for i, msg := range msgs {
		if str(msg["id"]) == messageID {
			index = i
			break
		}
	}
	if index < 0 {
		return nil, rpcError(-32002, "message_not_found", "message not found: "+messageID)
	}
	start := index - limit/2
	if start < 0 {
		start = 0
	}
	end := start + limit
	if end > len(msgs) {
		end = len(msgs)
	}
	if end-start < limit {
		start = end - limit
		if start < 0 {
			start = 0
		}
	}
	window := msgs[start:end]
	out := make([]any, len(window))
	for i, msg := range window {
		out[i] = msg
	}
	return map[string]any{"messages": out}, nil
}

func intValue(v any) int {
	switch n := v.(type) {
	case int:
		return n
	case float64:
		return int(n)
	default:
		return 0
	}
}
