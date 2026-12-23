package service

import (
	"context"
	"sort"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/model"
)

const (
	defaultSearchLimit  = 50
	maxSearchLimit      = 100
	maxSearchBots       = 20
	maxQueryRunes       = 200
	maxSnippetRunes     = 120
	defaultContextLimit = 100
	maxContextLimit     = 200
)

func findRuneMatch(text, query string) ([]rune, int, int, bool) {
	textRunes := []rune(text)
	lowerText := []rune(strings.ToLower(text))
	lowerQuery := []rune(strings.ToLower(query))
	if len(lowerQuery) == 0 || len(lowerQuery) > len(lowerText) {
		return nil, 0, 0, false
	}
	for i := 0; i+len(lowerQuery) <= len(lowerText); i++ {
		match := true
		for j := range lowerQuery {
			if lowerText[i+j] != lowerQuery[j] {
				match = false
				break
			}
		}
		if match {
			return textRunes, i, i + len(lowerQuery), true
		}
	}
	return textRunes, 0, 0, false
}

// buildSnippet returns at most 120 runes total (including ellipses) around
// the match with collapsed whitespace and ellipses when truncated.
func buildSnippet(text, query string) (string, bool) {
	runes, matchStart, matchEnd, ok := findRuneMatch(text, query)
	if !ok {
		return "", false
	}
	if len(runes) <= maxSnippetRunes {
		folded := strings.Join(strings.Fields(string(runes)), " ")
		if folded == "" {
			folded = string(runes[matchStart:matchEnd])
		}
		return folded, true
	}
	width := maxSnippetRunes
	var start, end int
	for i := 0; i < 2; i++ {
		if matchEnd-matchStart > width {
			matchEnd = matchStart + width
		}
		start = matchStart - (width-(matchEnd-matchStart))/2
		if start < 0 {
			start = 0
		}
		end = start + width
		if end > len(runes) {
			end = len(runes)
			start = end - width
			if start < 0 {
				start = 0
			}
		}
		budget := maxSnippetRunes
		if start > 0 {
			budget--
		}
		if end < len(runes) {
			budget--
		}
		if budget == width {
			break
		}
		width = budget
	}
	folded := strings.Join(strings.Fields(string(runes[start:end])), " ")
	if folded == "" {
		folded = strings.Join(strings.Fields(string(runes[matchStart:matchEnd])), " ")
	}
	if start > 0 {
		folded = "…" + folded
	}
	if end < len(runes) {
		folded += "…"
	}
	if n := []rune(folded); len(n) > maxSnippetRunes {
		folded = string(n[:maxSnippetRunes])
	}
	return folded, true
}

// SearchQuery scans Bot names and message text (case-insensitive literal
// substring) without any index.
func (s *Service) SearchQuery(ctx context.Context, query, botRef string, limit *int) (model.SearchResult, error) {
	trimmed := strings.TrimSpace(query)
	if n := len([]rune(trimmed)); n < 1 || n > maxQueryRunes {
		return model.SearchResult{}, invalidParams("query must be 1..200 characters after trimming")
	}
	lim := defaultSearchLimit
	if limit != nil {
		if *limit < 1 || *limit > maxSearchLimit {
			return model.SearchResult{}, invalidParams("limit must be between 1 and 100")
		}
		lim = *limit
	}
	var metas []model.BotMeta
	if strings.TrimSpace(botRef) != "" {
		meta, err := s.resolveBot(botRef)
		if err != nil {
			return model.SearchResult{}, err
		}
		metas = []model.BotMeta{meta}
	} else {
		var err error
		metas, err = s.store.ListMeta()
		if err != nil {
			return model.SearchResult{}, err
		}
	}
	lowerQuery := strings.ToLower(trimmed)
	bots := make([]model.Bot, 0)
	for _, meta := range metas {
		if strings.Contains(strings.ToLower(meta.Name), lowerQuery) && len(bots) < maxSearchBots {
			bots = append(bots, s.buildView(meta))
		}
	}
	type orderedHit struct {
		hit      model.SearchHit
		botOrder int
	}
	hits := make([]orderedHit, 0)
	for order, meta := range metas {
		msgs, err := s.store.ReadMessages(meta.ID)
		if err != nil {
			s.logger.Warn("search read messages failed", "bot", meta.ID, "err", err)
			continue
		}
		for _, msg := range msgs {
			if !strings.Contains(strings.ToLower(msg.Text), lowerQuery) {
				continue
			}
			snippet, ok := buildSnippet(msg.Text, trimmed)
			if !ok {
				continue
			}
			hits = append(hits, orderedHit{
				hit:      model.SearchHit{BotID: meta.ID, Message: msg, Snippet: snippet},
				botOrder: order,
			})
		}
	}
	sort.SliceStable(hits, func(i, j int) bool {
		a, b := hits[i], hits[j]
		if a.hit.Message.TS != b.hit.Message.TS {
			return a.hit.Message.TS > b.hit.Message.TS
		}
		if a.botOrder != b.botOrder {
			return a.botOrder < b.botOrder
		}
		return a.hit.Message.ID < b.hit.Message.ID
	})
	if len(hits) > lim {
		hits = hits[:lim]
	}
	messages := make([]model.SearchHit, 0, len(hits))
	for _, h := range hits {
		messages = append(messages, h.hit)
	}
	return model.SearchResult{Bots: bots, Messages: messages}, nil
}

// MessagesContext returns a contiguous window containing messageId.
func (s *Service) MessagesContext(ctx context.Context, botID, messageID string, limit *int) (model.ListMessagesResult, error) {
	if strings.TrimSpace(messageID) == "" {
		return model.ListMessagesResult{}, invalidParams("messageId is required")
	}
	lim := defaultContextLimit
	if limit != nil {
		if *limit < 1 || *limit > maxContextLimit {
			return model.ListMessagesResult{}, invalidParams("limit must be between 1 and 200")
		}
		lim = *limit
	}
	var result model.ListMessagesResult
	err := s.withBot(botID, func(meta model.BotMeta) error {
		msgs, err := s.store.ReadMessages(meta.ID)
		if err != nil {
			return err
		}
		target := -1
		for i := range msgs {
			if msgs[i].ID == messageID {
				target = i
				break
			}
		}
		if target < 0 {
			return messageNotFound(messageID)
		}
		n := len(msgs)
		if lim >= n {
			result = model.ListMessagesResult{Messages: append([]model.Message{}, msgs...)}
			return nil
		}
		start := target - (lim-1)/2
		if start < 0 {
			start = 0
		}
		end := start + lim
		if end > n {
			end = n
			start = n - lim
		}
		result = model.ListMessagesResult{Messages: append([]model.Message{}, msgs[start:end]...)}
		return nil
	})
	if err != nil {
		return model.ListMessagesResult{}, err
	}
	return result, nil
}
