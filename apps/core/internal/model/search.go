package model

// SearchHit is one message hit returned by search.query.
type SearchHit struct {
	BotID   string  `json:"botId"`
	Message Message `json:"message"`
	Snippet string  `json:"snippet"`
}

// SearchResult is the search.query result.
type SearchResult struct {
	Bots     []Bot       `json:"bots"`
	Messages []SearchHit `json:"messages"`
}
