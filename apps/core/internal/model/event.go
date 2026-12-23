package model

import "encoding/json"

// Event is one NDJSON event line after events.subscribe. bot.status always
// carries a "status" field, which may be null when there is no OSC 7501 state.
type Event struct {
	Type       string     `json:"type"`
	TS         string     `json:"ts"`
	BotID      string     `json:"botId,omitempty"`
	Bot        *Bot       `json:"bot,omitempty"`
	Message    *Message   `json:"message,omitempty"`
	QuestionID string     `json:"questionId,omitempty"`
	Status     *BotStatus `json:"status,omitempty"`
	Reason     string     `json:"reason,omitempty"`
}

// MarshalJSON emits status:null for bot.status when Status is nil while
// omitting status fields from other event types.
func (e Event) MarshalJSON() ([]byte, error) {
	if e.Type == EventBotStatus {
		return json.Marshal(struct {
			Type   string     `json:"type"`
			TS     string     `json:"ts"`
			BotID  string     `json:"botId"`
			Status *BotStatus `json:"status"`
			Reason string     `json:"reason,omitempty"`
		}{Type: e.Type, TS: e.TS, BotID: e.BotID, Status: e.Status, Reason: e.Reason})
	}
	type alias Event
	return json.Marshal(alias(e))
}
