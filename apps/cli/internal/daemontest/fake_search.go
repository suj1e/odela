package daemontest

import (
	"math"
	"sort"
	"strings"
	"unicode/utf8"
)

func (d *FakeDaemon) search(params map[string]any) (any, *RPCError) {
	query := strings.TrimSpace(str(params["query"]))
	if query == "" || utf8.RuneCountInString(query) > 200 {
		return nil, invalidParams("query must be 1..200 characters after trim")
	}
	limit := 50
	if raw, exists := params["limit"]; exists {
		f, isFloat := raw.(float64)
		if !isFloat || f != math.Trunc(f) || f < 1 || f > 100 {
			return nil, invalidParams("limit must be between 1 and 100")
		}
		limit = int(f)
	}
	var scoped map[string]any
	if rawBot, exists := params["botId"]; exists && rawBot != nil {
		ref := str(rawBot)
		if ref != "" {
			bot, rpcErr := d.resolveBotLocked(ref)
			if rpcErr != nil {
				return nil, rpcErr
			}
			scoped = bot
		}
	}
	lowerQuery := strings.ToLower(query)
	var botsOut []any
	for _, bot := range d.sortedBotsLocked() {
		botMap := bot.(map[string]any)
		if scoped != nil && str(botMap["id"]) != str(scoped["id"]) {
			continue
		}
		if strings.Contains(strings.ToLower(str(botMap["name"])), lowerQuery) && len(botsOut) < 20 {
			botsOut = append(botsOut, botMap)
		}
	}
	if botsOut == nil {
		botsOut = []any{}
	}

	var hits []map[string]any
	for _, botAny := range d.sortedBotsLocked() {
		bot := botAny.(map[string]any)
		botID := str(bot["id"])
		if scoped != nil && botID != str(scoped["id"]) {
			continue
		}
		for _, msg := range d.messages[botID] {
			text := str(msg["text"])
			index := strings.Index(strings.ToLower(text), lowerQuery)
			if index < 0 {
				continue
			}
			hits = append(hits, map[string]any{
				"botId":   botID,
				"message": msg,
				"snippet": makeSnippet(text, index, len(query)),
			})
		}
	}
	sort.SliceStable(hits, func(i, j int) bool {
		return str(hits[i]["message"].(map[string]any)["ts"]) > str(hits[j]["message"].(map[string]any)["ts"])
	})
	if len(hits) > limit {
		hits = hits[:limit]
	}
	hitsOut := make([]any, len(hits))
	for i, hit := range hits {
		hitsOut[i] = hit
	}
	return map[string]any{"bots": botsOut, "messages": hitsOut}, nil
}

// makeSnippet 生成匹配位置附近最多 120 字符的片段，折叠空白并加省略号。
func makeSnippet(text string, byteIndex, queryLen int) string {
	collapsed := strings.Join(strings.Fields(text), " ")
	runeIndex := utf8.RuneCountInString(text[:byteIndex])
	runes := []rune(collapsed)
	const maxLen = 120
	if len(runes) <= maxLen {
		return collapsed
	}
	start := runeIndex - maxLen/2
	if start < 0 {
		start = 0
	}
	end := start + maxLen
	if end > len(runes) {
		end = len(runes)
		start = end - maxLen
		if start < 0 {
			start = 0
		}
	}
	snippet := string(runes[start:end])
	if start > 0 {
		snippet = "…" + snippet
	}
	if end < len(runes) {
		snippet = snippet + "…"
	}
	return snippet
}
