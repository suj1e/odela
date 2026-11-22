package omp

import "encoding/json"

// wireFrame is the union of every OMP frame shape the adapter consumes. OMP
// sends many frame types that M1 has no workspace event for; unused fields stay
// zero and unknown frame types are filtered by the decoder.
type wireFrame struct {
	Type string `json:"type"`
	Id   string `json:"id"`

	Command  string          `json:"command"`
	Success  bool            `json:"success"`
	Data     json.RawMessage `json:"data"`
	Error    json.RawMessage `json:"error"`
	Payload  json.RawMessage `json:"payload"`
	Commands json.RawMessage `json:"commands"`

	ProtocolVersion           int   `json:"protocolVersion"`
	SupportedProtocolVersions []int `json:"supportedProtocolVersions"`
	MaxFrameBytes             int   `json:"maxFrameBytes"`

	Message               json.RawMessage `json:"message"`
	MessageId             string          `json:"messageId"`
	AssistantMessageEvent json.RawMessage `json:"assistantMessageEvent"`

	ToolCallId    string          `json:"toolCallId"`
	ToolName      string          `json:"toolName"`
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
	Timeout      int      `json:"timeout"`

	Status         string `json:"status"`
	SessionSettled bool   `json:"sessionSettled"`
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

// getStateData is the subset of get_state used for workspace SessionState.
type getStateData struct {
	Model *struct {
		Id       string `json:"id"`
		Provider string `json:"provider"`
	} `json:"model"`
	ThinkingLevel  string                 `json:"thinkingLevel"`
	SessionFile    string                 `json:"sessionFile"`
	SessionId      string                 `json:"sessionId"`
	MessageCount   int                    `json:"messageCount"`
	IsSettled      bool                   `json:"isSettled"`
	QueuedMessages map[string]interface{} `json:"queuedMessages"`
	TodoPhases     []string               `json:"todoPhases"`
	ContextUsage   *struct {
		Tokens        int     `json:"tokens"`
		ContextWindow int     `json:"contextWindow"`
		Percent       float32 `json:"percent"`
	} `json:"contextUsage"`
}

type outPrompt struct {
	Type    string           `json:"type"`
	Id      string           `json:"id"`
	Message string           `json:"message"`
	Images  []outPromptImage `json:"images,omitempty"`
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
