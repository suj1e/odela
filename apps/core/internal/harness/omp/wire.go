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
	Arguments     json.RawMessage `json:"arguments"`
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
	Operation    string   `json:"operation"`
	Content      *string  `json:"content,omitempty"`
	Timeout      int      `json:"timeout"`

	// Questions carries the extension ask dialog, which is available only
	// after set_ask_dialog enables it. The built-in ask tool uses form.
	Questions []wireAskQuestion `json:"questions"`

	// ExtensionPath and Event identify a failing extension hook reported by
	// extension_error frames.
	ExtensionPath string `json:"extensionPath"`
	Event         string `json:"event"`

	// Level, Source and the notice message use the same `message` key as agent
	// messages, so notices decode from raw (see handleNotice).
	Level  string `json:"level"`
	Source string `json:"source"`

	// raw keeps the undecoded frame for shapes whose `message` field conflicts
	// with the AgentMessage `message` field.
	raw json.RawMessage

	Status         string `json:"status"`
	SessionSettled bool   `json:"sessionSettled"`
	AgentInvoked   *bool  `json:"agentInvoked"`

	// Background lifecycle frames carry their own scalar payloads. The
	// workspace contract has no matching events, so each handler in
	// runtime_events.go maps them onto the closest existing event or state.
	Reason       string          `json:"reason"`
	Action       string          `json:"action"`
	Aborted      bool            `json:"aborted"`
	WillRetry    bool            `json:"willRetry"`
	Skipped      *bool           `json:"skipped"`
	Attempt      int             `json:"attempt"`
	MaxAttempts  int             `json:"maxAttempts"`
	DelayMs      int             `json:"delayMs"`
	ErrorMessage string          `json:"errorMessage"`
	FinalError   string          `json:"finalError"`
	From         string          `json:"from"`
	To           string          `json:"to"`
	Role         string          `json:"role"`
	Rules        json.RawMessage `json:"rules"`
	Todos        json.RawMessage `json:"todos"`
	Configured   string          `json:"configured"`
	Resolved     string          `json:"resolved"`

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
// Some frames (retry_fallback_succeeded, cache_warming_start) carry a model
// *string* under the same key, so both shapes decode instead of failing the
// whole frame.
type wireModel struct {
	Id       string `json:"id"`
	Provider string `json:"provider"`
	// Raw holds the string form when the frame sends a model reference.
	Raw string `json:"-"`
}

func (m *wireModel) UnmarshalJSON(data []byte) error {
	var text string
	if err := json.Unmarshal(data, &text); err == nil {
		m.Raw = text
		return nil
	}
	type modelObject wireModel
	var object modelObject
	if err := json.Unmarshal(data, &object); err != nil {
		return err
	}
	*m = wireModel(object)
	return nil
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
	Data      string          `json:"data"`
	MimeType  string          `json:"mimeType"`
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
	IsCompacting            bool                   `json:"isCompacting"`
	AutoCompactionEnabled   bool                   `json:"autoCompactionEnabled"`
	FastModeEnabled         bool                   `json:"fastModeEnabled"`
	FastModeActive          bool                   `json:"fastModeActive"`
	SlowModeSupported       bool                   `json:"slowModeSupported"`
	SlowModeEnabled         bool                   `json:"slowModeEnabled"`
	SlowModeScope           string                 `json:"slowModeScope"`
	SteeringMode            string                 `json:"steeringMode"`
	FollowUpMode            string                 `json:"followUpMode"`
	InterruptMode           string                 `json:"interruptMode"`
	QueuedMessages          map[string]interface{} `json:"queuedMessages"`
	TodoPhases              []json.RawMessage      `json:"todoPhases"`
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

// outAbortAndPrompt replaces the active run with a new prompt in one RPC
// command. OMP acknowledges scheduling immediately and reports completion
// through lifecycle events, so no response payload is correlated.
type outAbortAndPrompt struct {
	Type    string           `json:"type"`
	Id      string           `json:"id"`
	Message string           `json:"message"`
	Images  []outPromptImage `json:"images,omitempty"`
}

// outSetTodos replaces the session's todo phases. OMP returns the normalized
// phases, which the adapter mirrors into workspace state.
type outSetTodos struct {
	Type   string      `json:"type"`
	Id     string      `json:"id"`
	Phases []TodoPhase `json:"phases"`
}

type outUiResponse struct {
	Type      string       `json:"type"`
	Id        string       `json:"id"`
	Value     interface{}  `json:"value,omitempty"`
	Confirmed *bool        `json:"confirmed,omitempty"`
	Cancelled *bool        `json:"cancelled,omitempty"`
	Data      interface{}  `json:"data,omitempty"`
	Answers   *[]outAnswer `json:"answers,omitempty"`
}

// wireAskQuestion is one question of an extension ask dialog. Options never
// include an "Other" entry; hosts always offer free text.
type wireAskQuestion struct {
	Id          string          `json:"id"`
	Question    string          `json:"question"`
	Header      string          `json:"header"`
	Options     []wireAskOption `json:"options"`
	Multi       bool            `json:"multi"`
	Recommended *int            `json:"recommended"`
}

type wireAskOption struct {
	Label       string `json:"label"`
	Description string `json:"description"`
	Preview     string `json:"preview"`
}

// outAnswer is one answer of an ask dialog, in request question order.
type outAnswer struct {
	Id              string   `json:"id"`
	SelectedOptions []string `json:"selectedOptions"`
	CustomInput     *string  `json:"customInput,omitempty"`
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

type outQueryWire struct {
	Type               string  `json:"type"`
	Id                 string  `json:"id"`
	OutputPath         *string `json:"outputPath,omitempty"`
	CustomInstructions *string `json:"customInstructions,omitempty"`
	SessionPath        *string `json:"sessionPath,omitempty"`
	Cursor             *string `json:"cursor,omitempty"`
	Limit              *int    `json:"limit,omitempty"`
}

type outGetSubagentMessages struct {
	Type       string `json:"type"`
	Id         string `json:"id"`
	SubagentId string `json:"subagentId"`
	FromByte   int    `json:"fromByte,omitempty"`
}

type outGetSubagents struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

type outCancelSubagent struct {
	Type       string `json:"type"`
	Id         string `json:"id"`
	SubagentId string `json:"subagentId"`
}

type outSteerSubagent struct {
	Type       string `json:"type"`
	Id         string `json:"id"`
	SubagentId string `json:"subagentId"`
	Message    string `json:"message"`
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
