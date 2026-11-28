package omp

import "encoding/json"

// wireFrame is the union of every OMP frame shape the adapter consumes. OMP
// sends many frame types that M1 has no workspace event for; unused fields stay
// zero and unknown frame types are filtered by the decoder.
type wireFrame struct {
	Type string `json:"type"`
	Id   string `json:"id"`

	Command      string          `json:"command"`
	Success      bool            `json:"success"`
	Data         json.RawMessage `json:"data"`
	Error        json.RawMessage `json:"error"`
	OriginalType string          `json:"originalType"`
	Payload      json.RawMessage `json:"payload"`
	Commands     json.RawMessage `json:"commands"`

	ProtocolVersion           int   `json:"protocolVersion"`
	SupportedProtocolVersions []int `json:"supportedProtocolVersions"`
	MaxFrameBytes             int   `json:"maxFrameBytes"`
	MaxReassembledFrameBytes  int   `json:"maxReassembledFrameBytes"`

	Message               json.RawMessage `json:"message"`
	Messages              json.RawMessage `json:"messages"`
	MessageId             string          `json:"messageId"`
	IsTerminal            *bool           `json:"isTerminal"`
	AssistantMessageEvent json.RawMessage `json:"assistantMessageEvent"`

	ToolCallId    string          `json:"toolCallId"`
	ToolName      string          `json:"toolName"`
	Intent        string          `json:"intent"`
	Args          json.RawMessage `json:"args"`
	PartialResult json.RawMessage `json:"partialResult"`
	Result        json.RawMessage `json:"result"`
	IsError       bool            `json:"isError"`

	Method       string   `json:"method"`
	Title        string   `json:"title"`
	Options      []string `json:"options"`
	TargetId     string   `json:"targetId"`
	Secret       bool     `json:"secret"`
	Multiple     bool     `json:"multiple"`
	DefaultValue *string  `json:"defaultValue"`
	Html         string   `json:"html"`
	Url          string   `json:"url"`
	Timeout      int      `json:"timeout"`

	Status         string `json:"status"`
	SessionSettled bool   `json:"sessionSettled"`
	AgentInvoked   *bool  `json:"agentInvoked"`

	// Text is the payload of a command_output frame.
	Text string `json:"text"`

	// Steering and FollowUp carry the queue_update chip text. LiveSteered
	// counts leading steering entries already sent into the streaming
	// response; it is not part of the workspace event.
	Steering    []string `json:"steering"`
	FollowUp    []string `json:"followUp"`
	LiveSteered int      `json:"liveSteered"`

	// Record, RecordId and Delta carry side-question frames and responses.
	Record   json.RawMessage `json:"record"`
	RecordId string          `json:"recordId"`
	Delta    string          `json:"delta"`

	// SessionId, Title and ThinkingLevel are pushed by session_info_update,
	// config_update and session metadata frames.
	SessionId     string     `json:"sessionId"`
	ThinkingLevel string     `json:"thinkingLevel"`
	Model         *wireModel `json:"model"`

	// Goal and State carry goal_updated; either is null when the session has
	// no goal left.
	Goal  *wireGoal      `json:"goal"`
	State *wireGoalState `json:"state"`
}

// wireModel is the ModelInfo subset carried by get_state and config_update.
type wireModel struct {
	Id       string `json:"id"`
	Provider string `json:"provider"`
}

// omMessage is the OMP AgentMessage shape shared by live frames, get_messages_page
// and native session entries.
type omMessage struct {
	Role         string      `json:"role"`
	Content      []omContent `json:"content"`
	ToolCallId   string      `json:"toolCallId"`
	ToolName     string      `json:"toolName"`
	IsError      bool        `json:"isError"`
	StopReason   string      `json:"stopReason"`
	ErrorMessage string      `json:"errorMessage"`
	Timestamp    int64       `json:"timestamp"`
	Usage        *omUsage    `json:"usage"`
}

type omContent struct {
	Type      string          `json:"type"`
	Text      string          `json:"text"`
	Thinking  string          `json:"thinking"`
	Narration bool            `json:"narration"`
	Summary   bool            `json:"summary"`
	Id        string          `json:"id"`
	Name      string          `json:"name"`
	Arguments json.RawMessage `json:"arguments"`
}

type omUsage struct {
	Input           int     `json:"input"`
	Output          int     `json:"output"`
	CacheRead       int     `json:"cacheRead"`
	CacheWrite      int     `json:"cacheWrite"`
	TotalTokens     int     `json:"totalTokens"`
	ReasoningTokens int     `json:"reasoningTokens"`
	Cost            *omCost `json:"cost"`
}

type omCost struct {
	Total float64 `json:"total"`
}

type omAssistantEvent struct {
	Type  string `json:"type"`
	Delta string `json:"delta"`
}

// wireBtwRecord is OMP's side-question record as carried by btw_record frames,
// the btw response and each get_btw_history entry. Follow-ups are part of the
// OMP shape but the workspace record is the topic's first turn for now.
type wireBtwRecord struct {
	Id        string  `json:"id"`
	Question  string  `json:"question"`
	Answer    string  `json:"answer"`
	Status    string  `json:"status"`
	CreatedAt int64   `json:"createdAt"`
	UpdatedAt int64   `json:"updatedAt"`
	LeafId    *string `json:"leafId"`
	Error     *string `json:"error"`
}

type outBtwAsk struct {
	Type     string  `json:"type"`
	Id       string  `json:"id"`
	Question string  `json:"question"`
	RecordId *string `json:"recordId,omitempty"`
}

type outBtwCancel struct {
	Type     string  `json:"type"`
	Id       string  `json:"id"`
	RecordId *string `json:"recordId,omitempty"`
}

type outGetBtwHistory struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

// outCompact asks OMP to compact the live context. OMP answers with the
// CompactionResult only after the compaction committed, so the response is the
// completion signal.
type outCompact struct {
	Type               string  `json:"type"`
	Id                 string  `json:"id"`
	CustomInstructions *string `json:"customInstructions,omitempty"`
}

// getStateData is the subset of get_state used for workspace SessionState.
type getStateData struct {
	Model *struct {
		Id       string `json:"id"`
		Provider string `json:"provider"`
	} `json:"model"`
	ThinkingLevel           string                 `json:"thinkingLevel"`
	ConfiguredThinkingLevel string                 `json:"configuredThinkingLevel"`
	SessionFile             string                 `json:"sessionFile"`
	SessionId               string                 `json:"sessionId"`
	MessageCount            int                    `json:"messageCount"`
	IsSettled               bool                   `json:"isSettled"`
	QueuedMessages          map[string]interface{} `json:"queuedMessages"`
	TodoPhases              []string               `json:"todoPhases"`
	ContextUsage            *struct {
		Tokens        int     `json:"tokens"`
		ContextWindow int     `json:"contextWindow"`
		Percent       float32 `json:"percent"`
	} `json:"contextUsage"`
}

type outPrompt struct {
	Type              string           `json:"type"`
	Id                string           `json:"id"`
	Message           string           `json:"message"`
	Images            []outPromptImage `json:"images,omitempty"`
	StreamingBehavior *string          `json:"streamingBehavior,omitempty"`
}

type outRemoveQueuedMessage struct {
	Type    string `json:"type"`
	Id      string `json:"id"`
	Message string `json:"message"`
	Queue   string `json:"queue"`
}

type outPromoteQueuedMessage struct {
	Type    string `json:"type"`
	Id      string `json:"id"`
	Message string `json:"message"`
}

type outPromptImage struct {
	Type     string  `json:"type"`
	Data     string  `json:"data"`
	MimeType string  `json:"mimeType"`
	Detail   *string `json:"detail,omitempty"`
}

type outAbort struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

type outUiResponse struct {
	Type      string      `json:"type"`
	Id        string      `json:"id"`
	Value     interface{} `json:"value,omitempty"`
	Confirmed *bool       `json:"confirmed,omitempty"`
	Cancelled *bool       `json:"cancelled,omitempty"`
	Data      interface{} `json:"data,omitempty"`
}

type outGetState struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

type outNegotiateProtocol struct {
	Type            string `json:"type"`
	Id              string `json:"id"`
	ProtocolVersion int    `json:"protocolVersion"`
}

type outSetAskDialog struct {
	Type    string `json:"type"`
	Id      string `json:"id"`
	Enabled bool   `json:"enabled"`
}

type outSetSubagentSubscription struct {
	Type  string `json:"type"`
	Id    string `json:"id"`
	Level string `json:"level"`
}

type outGetAvailableCommands struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

type outGetSubagentMessages struct {
	Type       string `json:"type"`
	Id         string `json:"id"`
	SubagentId string `json:"subagentId"`
	FromByte   int    `json:"fromByte,omitempty"`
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

type outPredictWord struct {
	Type   string `json:"type"`
	Id     string `json:"id"`
	Text   string `json:"text"`
	Cursor int    `json:"cursor"`
}
