package model

import "encoding/json"

// Event is one NDJSON event line after events.subscribe. bot.status always
// carries a "status" field (possibly null); bot.unread always carries
// unreadCount and lastReadMessageId (possibly null).
type Event struct {
	Type              string     `json:"type"`
	TS                string     `json:"ts"`
	BotID             string     `json:"botId,omitempty"`
	Bot               *Bot       `json:"bot,omitempty"`
	Message           *Message   `json:"message,omitempty"`
	QuestionID        string     `json:"questionId,omitempty"`
	Status            *BotStatus `json:"status,omitempty"`
	Reason            string     `json:"reason,omitempty"`
	UnreadCount       int        `json:"unreadCount,omitempty"`
	LastReadMessageID *string    `json:"lastReadMessageId,omitempty"`
}

// MarshalJSON emits exact contract shapes for bot.status and bot.unread while
// omitting status/unread fields from other event types.
func (e Event) MarshalJSON() ([]byte, error) {
	switch e.Type {
	case EventBotStatus:
		return json.Marshal(struct {
			Type   string     `json:"type"`
			TS     string     `json:"ts"`
			BotID  string     `json:"botId"`
			Status *BotStatus `json:"status"`
			Reason string     `json:"reason,omitempty"`
		}{Type: e.Type, TS: e.TS, BotID: e.BotID, Status: e.Status, Reason: e.Reason})
	case EventBotUnread:
		return json.Marshal(struct {
			Type              string  `json:"type"`
			TS                string  `json:"ts"`
			BotID             string  `json:"botId"`
			UnreadCount       int     `json:"unreadCount"`
			LastReadMessageID *string `json:"lastReadMessageId"`
		}{Type: e.Type, TS: e.TS, BotID: e.BotID, UnreadCount: e.UnreadCount, LastReadMessageID: e.LastReadMessageID})
	}
	type alias Event
	return json.Marshal(alias(e))
}
