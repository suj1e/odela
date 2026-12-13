package pi

import (
	"encoding/json"
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/media"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// wireFrame is the union of every Pi RPC frame the adapter consumes. Pi and
// Pi message shapes; unknown frame types stay zero and are dropped.
type wireFrame struct {
	Type string `json:"type"`
	Id   string `json:"id"`

	Command string          `json:"command"`
	Success bool            `json:"success"`
	Data    json.RawMessage `json:"data"`
	Error   json.RawMessage `json:"error"`

	Message               json.RawMessage `json:"message"`
	AssistantMessageEvent json.RawMessage `json:"assistantMessageEvent"`
	Usage                 *piUsage        `json:"usage"`

	ToolCallId    string          `json:"toolCallId"`
	ToolName      string          `json:"toolName"`
	Args          json.RawMessage `json:"args"`
	PartialResult json.RawMessage `json:"partialResult"`
	Result        json.RawMessage `json:"result"`
	IsError       bool            `json:"isError"`

	Messages  []json.RawMessage `json:"messages"`
	WillRetry bool              `json:"willRetry"`
	Aborted   bool              `json:"aborted"`

	Method  string          `json:"method"`
	Title   string          `json:"title"`
	Options []string        `json:"options"`
	Value   json.RawMessage `json:"value"`

	// Dialogs: confirm carries text in message, input a placeholder, editor a
	// prefill. timeout is milliseconds; Pi resolves on its own when it elapses.
	Timeout     *int   `json:"timeout"`
	Placeholder string `json:"placeholder"`
	Prefill     string `json:"prefill"`

	// Live state and catalog frames.
	Level string `json:"level"`
	Name  string `json:"name"`

	// queue_update carries the pending steering and follow-up chip text.
	Steering []string `json:"steering"`
	FollowUp []string `json:"followUp"`

	// bash_execution_update carries one streamed shell chunk keyed by the
	// originating bash command id.
	Delta string `json:"delta"`

	// Retry and compaction lifecycle frames. Retry events carry their own
	// failure text; compaction_end also reuses the generic ErrorMessage field.
	Attempt      int    `json:"attempt"`
	MaxAttempts  int    `json:"maxAttempts"`
	DelayMs      int    `json:"delayMs"`
	FinalError   string `json:"finalError"`
	ErrorMessage string `json:"errorMessage"`
	Reason       string `json:"reason"`

	// extension_error names the extension and hook that failed.
	ExtensionPath string `json:"extensionPath"`
	Event         string `json:"event"`

	// Fire-and-forget host UI fields.
	NotifyType      string   `json:"notifyType"`
	StatusKey       string   `json:"statusKey"`
	StatusText      *string  `json:"statusText"`
	Text            string   `json:"text"`
	WidgetKey       string   `json:"widgetKey"`
	WidgetLines     []string `json:"widgetLines"`
	WidgetPlacement string   `json:"widgetPlacement"`
}

// piMessage is the AgentMessage shape Pi uses for streaming and history.
type piMessage struct {
	Role         string          `json:"role"`
	Content      json.RawMessage `json:"content"`
	ToolCallId   string          `json:"toolCallId"`
	ToolName     string          `json:"toolName"`
	IsError      bool            `json:"isError"`
	StopReason   string          `json:"stopReason"`
	ErrorMessage string          `json:"errorMessage"`
	Timestamp    int64           `json:"timestamp"`
	Usage        *piUsage        `json:"usage"`

	// bashExecution rows persisted by Pi's user-bash path.
	Command            string `json:"command"`
	Output             string `json:"output"`
	ExitCode           *int   `json:"exitCode"`
	Cancelled          bool   `json:"cancelled"`
	Truncated          bool   `json:"truncated"`
	FullOutputPath     string `json:"fullOutputPath"`
	ExcludeFromContext bool   `json:"excludeFromContext"`

	// Sections belongs to the system message Pi injects into agent_end; it is
	// deliberately decoded only so the adapter can recognize and drop it.
	Sections json.RawMessage `json:"sections"`
}

// piContent is one content block. Plain string content (system prompts) is
// normalized into a single text block by decodeContent.
type piContent struct {
	Type      string          `json:"type"`
	Text      string          `json:"text"`
	Thinking  string          `json:"thinking"`
	Narration bool            `json:"narration"`
	Id        string          `json:"id"`
	Name      string          `json:"name"`
	Arguments json.RawMessage `json:"arguments"`
	Data      string          `json:"data"`
	MimeType  string          `json:"mimeType"`
}

// piUsage normalizes Pi's usage. Pi calls reasoning tokens "reasoning" while
// the workspace contract calls them "reasoningTokens".
type piUsage struct {
	Input       int     `json:"input"`
	Output      int     `json:"output"`
	CacheRead   int     `json:"cacheRead"`
	CacheWrite  int     `json:"cacheWrite"`
	TotalTokens int     `json:"totalTokens"`
	Reasoning   int     `json:"reasoning"`
	Cost        *piCost `json:"cost"`
}

type piCost struct {
	Total float64 `json:"total"`
}

type piAssistantEvent struct {
	Type         string          `json:"type"`
	Delta        string          `json:"delta"`
	ContentIndex int             `json:"contentIndex"`
	Content      string          `json:"content"`
	ToolCall     json.RawMessage `json:"toolCall"`
}

// getStateData is the subset of the get_state response the adapter keeps.
type getStateData struct {
	Model         *piModel `json:"model"`
	ThinkingLevel string   `json:"thinkingLevel"`
	IsStreaming   bool     `json:"isStreaming"`
	IsCompacting  bool     `json:"isCompacting"`
	// AutoCompactionEnabled is the only automatic toggle Pi reports in
	// get_state; auto retry has no get_state field and is known only after a
	// successful set_auto_retry.
	AutoCompactionEnabled bool              `json:"autoCompactionEnabled"`
	SteeringMode          string            `json:"steeringMode"`
	FollowUpMode          string            `json:"followUpMode"`
	SessionFile           string            `json:"sessionFile"`
	SessionId             string            `json:"sessionId"`
	SessionName           string            `json:"sessionName"`
	MessageCount          int               `json:"messageCount"`
	PendingMessages       int               `json:"pendingMessageCount"`
	ContextUsage          *contextUsageData `json:"contextUsage"`
}

// piModel is the part of Pi's Model object the adapter needs. get_state and
// set_model return the full object; provider plus id is the workspace model ref.
type piModel struct {
	Id       string `json:"id"`
	Name     string `json:"name"`
	Provider string `json:"provider"`
	// Reasoning and ThinkingLevelMap describe which thinking levels the model
	// supports; get_available_models returns both on every model.
	Reasoning        bool               `json:"reasoning"`
	ThinkingLevelMap map[string]*string `json:"thinkingLevelMap"`
	ContextWindow    int                `json:"contextWindow"`
}

// contextUsageData is Pi's context window estimate. Pi reports tokens and
// percent as null right after compaction, so both stay nullable.
type contextUsageData struct {
	Tokens        *int     `json:"tokens"`
	ContextWindow *int     `json:"contextWindow"`
	Percent       *float32 `json:"percent"`
}

// sessionStatsData is the subset of get_session_stats the adapter keeps.
type sessionStatsData struct {
	SessionFile  string            `json:"sessionFile"`
	SessionId    string            `json:"sessionId"`
	ContextUsage *contextUsageData `json:"contextUsage"`
}

// decodeContent turns Pi's content union (string or block array) into blocks.
func decodeContent(raw json.RawMessage) []piContent {
	if len(raw) == 0 {
		return nil
	}
	var text string
	if err := json.Unmarshal(raw, &text); err == nil {
		if text == "" {
			return nil
		}
		return []piContent{{Type: "text", Text: text}}
	}
	var blocks []piContent
	if err := json.Unmarshal(raw, &blocks); err != nil {
		return nil
	}
	return blocks
}

// messageRole maps a Pi role to the workspace role. System and unknown roles
// report ok=false so their frames never reach the transcript.
func messageRole(role string) (protocol.MessageRole, bool) {
	switch role {
	case "user":
		return protocol.MessageRoleUser, true
	case "assistant":
		return protocol.MessageRoleAssistant, true
	case "toolResult", "tool":
		return protocol.MessageRoleTool, true
	default:
		return "", false
	}
}

// messageID synthesizes a stable message id. Pi provides no ids; the pair of
// role and millisecond timestamp is stable across resume and replay, and the
// ordinal disambiguates messages sharing a timestamp within one run.
func messageID(role string, timestamp int64, ordinal int) string {
	id := fmt.Sprintf("pi-%s-%d", role, timestamp)
	if ordinal > 0 {
		id = fmt.Sprintf("%s-%d", id, ordinal)
	}
	return id
}

// messageParts converts Pi content blocks into workspace parts. Part ids are
// unique within the message, which is all the contract requires.
func messageParts(id string, blocks []piContent) []protocol.MessagePart {
	parts := make([]protocol.MessagePart, 0, len(blocks))
	for index, block := range blocks {
		partID := fmt.Sprintf("%s-p%d", id, index)
		switch block.Type {
		case "thinking":
			text := block.Thinking
			part := protocol.MessagePart{Id: partID, Type: protocol.MessagePartTypeThinking, Text: &text}
			if block.Narration {
				part.Narration = new(true)
			}
			parts = append(parts, part)
		case "toolCall":
			callID := block.Id
			if callID == "" {
				callID = partID
			}
			part := protocol.MessagePart{
				Id:         partID,
				Type:       protocol.MessagePartTypeTool,
				ToolCallId: &callID,
			}
			if block.Name != "" {
				name := block.Name
				part.ToolName = &name
			}
			if len(block.Arguments) > 0 {
				args := string(block.Arguments)
				part.ToolArgs = &args
			}
			parts = append(parts, part)
		case "image":
			if image := piImage(block); image != nil {
				parts = append(parts, protocol.MessagePart{Id: partID, Type: protocol.MessagePartTypeImage, Image: image})
			}
		case "text":
			text := block.Text
			parts = append(parts, protocol.MessagePart{Id: partID, Type: protocol.MessagePartTypeText, Text: &text})
		default:
			if block.Text != "" {
				text := block.Text
				parts = append(parts, protocol.MessagePart{Id: partID, Type: protocol.MessagePartTypeText, Text: &text})
			}
		}
	}
	return parts
}

func withoutImageParts(parts []protocol.MessagePart) []protocol.MessagePart {
	kept := make([]protocol.MessagePart, 0, len(parts))
	for _, part := range parts {
		if part.Type != protocol.MessagePartTypeImage {
			kept = append(kept, part)
		}
	}
	return kept
}

func piImage(content piContent) *protocol.InlineImage {
	return media.Inline(content.Data, content.MimeType, "")
}

// workspaceMessage maps one Pi message to a workspace message. It reports
// ok=false for system messages and content Pi uses for its own bookkeeping.
func workspaceMessage(sessionID, id string, message piMessage, turnID *string) (protocol.Message, bool) {
	role, ok := messageRole(message.Role)
	if !ok {
		return protocol.Message{}, false
	}
	parts := messageParts(id, decodeContent(message.Content))
	if role == protocol.MessageRoleTool {
		// Tool images are carried by protocol.Tool.Images and rendered in the
		// tool card. Keeping them in the tool transcript message duplicates
		// megabytes of base64 in every snapshot and is never displayed.
		parts = withoutImageParts(parts)
	}
	result := protocol.Message{
		Id:        id,
		SessionId: sessionID,
		Role:      role,
		TurnId:    turnID,
		Parts:     parts,
		Usage:     workspaceUsage(message.Usage),
	}
	if message.Timestamp > 0 {
		result.CreatedAt = unixMilli(message.Timestamp)
	}
	if message.ToolCallId != "" && len(result.Parts) == 0 {
		callID := message.ToolCallId
		result.Parts = []protocol.MessagePart{{
			Id:         id + "-p0",
			Type:       protocol.MessagePartTypeTool,
			ToolCallId: &callID,
		}}
	}
	return result, true
}

// workspaceUsage normalizes Pi usage, including reasoning → reasoningTokens.
func workspaceUsage(usage *piUsage) *protocol.Usage {
	if usage == nil {
		return nil
	}
	input, output := usage.Input, usage.Output
	cacheRead, cacheWrite := usage.CacheRead, usage.CacheWrite
	total, reasoning := usage.TotalTokens, usage.Reasoning
	result := &protocol.Usage{
		InputTokens:      &input,
		OutputTokens:     &output,
		CacheReadTokens:  &cacheRead,
		CacheWriteTokens: &cacheWrite,
		TotalTokens:      &total,
		ReasoningTokens:  &reasoning,
	}
	if usage.Cost != nil {
		cost := float32(usage.Cost.Total)
		result.Cost = &cost
	}
	return result
}

type outSetModel struct {
	Type     string `json:"type"`
	Id       string `json:"id"`
	Provider string `json:"provider"`
	ModelID  string `json:"modelId"`
}

type outSetThinking struct {
	Type  string `json:"type"`
	Id    string `json:"id"`
	Level string `json:"level"`
}

type outSetSessionName struct {
	Type string `json:"type"`
	Id   string `json:"id"`
	Name string `json:"name"`
}
