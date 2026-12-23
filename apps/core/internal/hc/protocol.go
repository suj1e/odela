package hc

import "encoding/json"

// Official hc JSON-RPC method names (see `hc schema`).
const (
	MethodTerminalRun     = "terminal.run"
	MethodTerminalSend    = "terminal.send"
	MethodTerminalGet     = "terminal.get"
	MethodTerminalKill    = "terminal.kill"
	MethodTerminalRm      = "terminal.rm"
	MethodTerminalList    = "terminal.list"
	MethodEventsSubscribe = "events.subscribe"
)

// Labels attached to odela-managed terminals; events.subscribe/list filter on
// the shared label while odela.bot identifies the owning Bot.
const (
	ManagedLabelKey   = "odela"
	ManagedLabelValue = "managed"
	BotLabelKey       = "odela.bot"
)

// ManagedLabels returns the official label map for one Bot terminal.
func ManagedLabels(botID string) map[string]string {
	return map[string]string{
		ManagedLabelKey: ManagedLabelValue,
		BotLabelKey:     botID,
	}
}

// ManagedFilterLabels returns the label filter for list/events.subscribe.
func ManagedFilterLabels() map[string]string {
	return map[string]string{ManagedLabelKey: ManagedLabelValue}
}

// Status is one OSC 7501 record (official Status schema).
type Status struct {
	App   string `json:"app,omitempty"`
	State string `json:"state"`
	Title string `json:"title,omitempty"`
	Msg   string `json:"msg,omitempty"`
}

// Terminal mirrors the official Terminal schema fields odela consumes.
type Terminal struct {
	Address  string            `json:"address"`
	Name     string            `json:"name,omitempty"`
	Cwd      string            `json:"cwd,omitempty"`
	Argv     []string          `json:"argv,omitempty"`
	Labels   map[string]string `json:"labels,omitempty"`
	State    string            `json:"state"`
	Status   *Status           `json:"status"`
	StatusMs uint64            `json:"status_ms,omitempty"`
}

// SendResult mirrors the official terminal.send result.
type SendResult struct {
	Started *bool   `json:"started,omitempty"`
	Status  *string `json:"status,omitempty"`
	Turn    uint64  `json:"turn"`
}

// RemoveResult mirrors the official terminal.rm result.
type RemoveResult struct {
	Removed string `json:"removed"`
}

// ListResult mirrors the official terminal.list result.
type ListResult struct {
	Terminals      []Terminal      `json:"terminals"`
	HiddenFinished int             `json:"hidden_finished"`
	Machines       json.RawMessage `json:"machines,omitempty"`
}

// SubscribeResult mirrors the official events.subscribe result.
type SubscribeResult struct {
	Channel   *uint32    `json:"channel"`
	Seq       uint64     `json:"seq"`
	Terminals []Terminal `json:"terminals"`
}

// Event is one official event notification params object.
type Event struct {
	Seq      uint64          `json:"seq"`
	Terminal string          `json:"terminal,omitempty"`
	Type     string          `json:"type"`
	Data     json.RawMessage `json:"data,omitempty"`
}

// LaunchSpec is odela's typed input for terminal.run.
type LaunchSpec struct {
	Name      string
	Workspace string
	Agent     string
	BotID     string
	Socket    string
}

// RunParams mirrors the terminal.run params odela sends (official schema).
type RunParams struct {
	Argv          []string          `json:"argv"`
	Name          string            `json:"name,omitempty"`
	Cwd           string            `json:"cwd"`
	Env           map[string]string `json:"env,omitempty"`
	Labels        map[string]string `json:"labels,omitempty"`
	NoNotify      bool              `json:"no_notify"`
	NoParent      bool              `json:"no_parent"`
	OutliveParent bool              `json:"outlive_parent"`
}

// SendParams mirrors terminal.send params.
type SendParams struct {
	Terminal string `json:"terminal"`
	Text     string `json:"text"`
}

// TerminalRefParams is the params shared by terminal.get/kill/rm.
type TerminalRefParams struct {
	Terminal string `json:"terminal"`
}

// ListParams mirrors terminal.list params.
type ListParams struct {
	All    bool              `json:"all,omitempty"`
	Labels map[string]string `json:"labels,omitempty"`
}

// SubscribeParams mirrors events.subscribe params subset odela uses.
type SubscribeParams struct {
	Labels   map[string]string `json:"labels,omitempty"`
	Terminal string            `json:"terminal,omitempty"`
}

type rpcRequest struct {
	JSONRPC string `json:"jsonrpc"`
	ID      uint64 `json:"id"`
	Method  string `json:"method"`
	Params  any    `json:"params"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    *struct {
		Kind string `json:"kind"`
	} `json:"data"`
}

func newAPIError(method string, e *rpcError) *Error {
	kind := ""
	if e.Data != nil {
		kind = e.Data.Kind
	}
	return &Error{Method: method, Code: e.Code, Kind: kind, Message: e.Message}
}

func buildRequest(id uint64, method string, params any) ([]byte, error) {
	return json.Marshal(rpcRequest{JSONRPC: "2.0", ID: id, Method: method, Params: params})
}
