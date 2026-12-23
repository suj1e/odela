// Package model holds odela's domain and wire types, aligned with contracts/.
package model

// Role is who authored a timeline message.
type Role string

const (
	RoleUser   Role = "user"
	RoleBot    Role = "bot"
	RoleSystem Role = "system"
)

// Kind is the message shape in the timeline.
type Kind string

const (
	KindText     Kind = "text"
	KindQuestion Kind = "question"
)

// BotStatus mirrors one of the five OSC 7501 status words reported by hc.
// When no status is available, wire values are null (never a sixth state).
type BotStatus string

const (
	StatusIdle    BotStatus = "idle"
	StatusWorking BotStatus = "working"
	StatusDone    BotStatus = "done"
	StatusBlocked BotStatus = "blocked"
	StatusError   BotStatus = "error"
)

// StatusPtr returns a pointer to s for nullable wire fields.
func StatusPtr(s BotStatus) *BotStatus { return &s }

// Event types pushed over an events.subscribe connection.
const (
	EventMessageCreated = "message.created"
	EventBotCreated     = "bot.created"
	EventBotUpdated     = "bot.updated"
	EventBotDeleted     = "bot.deleted"
	EventBotStatus      = "bot.status"
	EventBotUnread      = "bot.unread"
)

// Default Bot identity created on first start (all-new product; no legacy default).
const (
	DefaultBotID   = "odela"
	DefaultBotName = "odela"
)

// Config is the persisted global configuration (config.json).
type Config struct {
	DefaultAgent string `json:"default_agent"`
}

// DefaultConfig returns odela's initial config; pi is the default agent.
func DefaultConfig() Config {
	return Config{DefaultAgent: "pi"}
}

// BotMeta is persisted as bots/<id>/meta.json.
type BotMeta struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Color       string `json:"color"`
	Avatar      string `json:"avatar,omitempty"`
	Workspace   string `json:"workspace"`
	Agent       string `json:"agent"`
	TerminalRef string `json:"terminal_ref"`
	CreatedAt   string `json:"created_at"`
}

// Bot is the wire view of a Bot (meta plus live status and last message).
// Status is null when hc reports no OSC 7501 state or the terminal is missing.
type Bot struct {
	BotMeta
	Status            *BotStatus `json:"status"`
	LastMessage       *Message   `json:"last_message"`
	UnreadCount       int        `json:"unread_count"`
	LastReadMessageID *string    `json:"last_read_message_id"`
}

// Message is one timeline row in messages.jsonl and on the wire.
type Message struct {
	ID          string       `json:"id"`
	TS          string       `json:"ts"`
	Role        Role         `json:"role"`
	Kind        Kind         `json:"kind"`
	Text        string       `json:"text"`
	Options     []string     `json:"options,omitempty"`
	Answered    *bool        `json:"answered,omitempty"`
	Attachments []Attachment `json:"attachments,omitempty"`
}

// RPC result shapes, one per method family.

type ListBotsResult struct {
	Bots []Bot `json:"bots"`
}

type BotResult struct {
	Bot Bot `json:"bot"`
}

type DeleteBotResult struct {
	Deleted bool   `json:"deleted"`
	ID      string `json:"id"`
}

type ListMessagesResult struct {
	Messages []Message `json:"messages"`
}

type MessageResult struct {
	Message Message `json:"message"`
}

type SendToBotResult struct {
	Message   Message  `json:"message"`
	Delivered bool     `json:"delivered"`
	Notice    *Message `json:"notice,omitempty"`
}

type AnswerResult struct {
	Question  Message  `json:"question"`
	Message   Message  `json:"message"`
	Delivered bool     `json:"delivered"`
	Notice    *Message `json:"notice,omitempty"`
}

type SubscribeResult struct {
	Subscribed bool `json:"subscribed"`
}

type ConfigResult struct {
	DefaultAgent  string `json:"default_agent"`
	WorkspaceRoot string `json:"workspace_root"`
	DataDir       string `json:"data_dir"`
}

type SuggestBotResult struct {
	Name      string `json:"name"`
	Color     string `json:"color"`
	Avatar    Avatar `json:"avatar"`
	Workspace string `json:"workspace"`
}
