package daemontest

import (
	"encoding/json"
	"regexp"
	"sort"
	"strings"
	"sync"
)

const (
	fakeWorkspaceRoot = "/home/me/odela-workspace"
	fakeDataDir       = "/home/me/.odela"
	fakeDefaultAgent  = "pi"
	fakeDefaultColor  = "#3b82f6"
)

var (
	botRefPattern       = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,31}$`)
	colorPattern        = regexp.MustCompile(`^#[0-9a-f]{6}$`)
	attachmentIDPattern = regexp.MustCompile(`^a_[0-9a-f]{12}$`)
	avatarPattern       = regexp.MustCompile(`^blob-[0-4]$`)
)

// Call 记录一次 fake daemon 收到的调用。
type Call struct {
	Method string
	Params map[string]any
}

// FakeDaemon 是按 contracts/openrpc.json 契约实现的内存版 fake daemon，
// 供 CLI/MCP 测试断言参数、错误 data.kind 与闭环语义。
type FakeDaemon struct {
	mu             sync.Mutex
	calls          []Call
	bots           []map[string]any
	messages       map[string][]map[string]any
	attachments    map[string]map[string]any
	attachmentData map[string][]byte
	attachmentBot  map[string]string
	seq            int
	attSeq         int
	failSendToBot  bool
}

// NewFakeDaemon 创建空的 fake daemon 状态。
func NewFakeDaemon() *FakeDaemon {
	return &FakeDaemon{
		messages:       map[string][]map[string]any{},
		attachments:    map[string]map[string]any{},
		attachmentData: map[string][]byte{},
		attachmentBot:  map[string]string{},
	}
}

// SetFailSendToBot 让 messages.sendToBot 模拟 hc send 失败（追加 system 提示、delivered=false）。
func (d *FakeDaemon) SetFailSendToBot(enabled bool) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.failSendToBot = enabled
}

// Handler 返回给 daemontest.Server 使用的处理函数。
func (d *FakeDaemon) Handler() Handler {
	return func(req Request) (any, *RPCError) {
		params := map[string]any{}
		if len(req.Params) > 0 {
			if err := json.Unmarshal(req.Params, &params); err != nil {
				return nil, invalidParams("invalid params")
			}
		}
		d.mu.Lock()
		defer d.mu.Unlock()
		d.calls = append(d.calls, Call{Method: req.Method, Params: params})
		return d.dispatch(req.Method, params)
	}
}

// Calls 返回调用记录的副本。
func (d *FakeDaemon) Calls() []Call {
	d.mu.Lock()
	defer d.mu.Unlock()
	out := make([]Call, len(d.calls))
	copy(out, d.calls)
	return out
}

// LastCall 返回某方法最近一次调用，供断言参数。
func (d *FakeDaemon) LastCall(method string) (Call, bool) {
	d.mu.Lock()
	defer d.mu.Unlock()
	for i := len(d.calls) - 1; i >= 0; i-- {
		if d.calls[i].Method == method {
			return d.calls[i], true
		}
	}
	return Call{}, false
}

func (d *FakeDaemon) dispatch(method string, params map[string]any) (any, *RPCError) {
	switch method {
	case "bots.list":
		return map[string]any{"bots": d.sortedBotsLocked()}, nil
	case "bots.get":
		bot, rpcErr := d.resolveBotLocked(str(params["id"]))
		if rpcErr != nil {
			return nil, rpcErr
		}
		return map[string]any{"bot": bot}, nil
	case "bots.suggest":
		return d.suggestBot(params)
	case "bots.create":
		return d.createBot(params)
	case "bots.update":
		return d.updateBot(params)
	case "bots.delete":
		bot, rpcErr := d.resolveBotLocked(str(params["id"]))
		if rpcErr != nil {
			return nil, rpcErr
		}
		return d.deleteBot(str(bot["id"]))
	case "config.get":
		return map[string]any{
			"default_agent":  fakeDefaultAgent,
			"workspace_root": fakeWorkspaceRoot,
			"data_dir":       fakeDataDir,
		}, nil
	case "messages.list":
		return d.listMessages(params)
	case "messages.sendToBot":
		return d.sendToBot(params)
	case "messages.sendToUser":
		return d.sendMessage(params, "bot", "text", nil)
	case "messages.askUser":
		return d.askUser(params)
	case "messages.answer":
		return d.answer(params)
	case "messages.markRead":
		return d.markRead(params)
	case "messages.context":
		return d.context(params)
	case "search.query":
		return d.search(params)
	case "attachments.import":
		return d.importAttachment(params)
	case "attachments.read":
		return d.readAttachment(params)
	case "attachments.discard":
		return d.discardAttachment(params)
	default:
		return nil, rpcError(-32601, "method_not_found", "method not found: "+method)
	}
}

func (d *FakeDaemon) sortedBotsLocked() []any {
	sorted := append([]map[string]any{}, d.bots...)
	sort.SliceStable(sorted, func(i, j int) bool {
		if str(sorted[i]["id"]) == "odela" {
			return true
		}
		if str(sorted[j]["id"]) == "odela" {
			return false
		}
		if str(sorted[i]["created_at"]) != str(sorted[j]["created_at"]) {
			return str(sorted[i]["created_at"]) < str(sorted[j]["created_at"])
		}
		return str(sorted[i]["name"]) < str(sorted[j]["name"])
	})
	out := make([]any, len(sorted))
	for i, bot := range sorted {
		out[i] = bot
	}
	return out
}

func (d *FakeDaemon) resolveBotLocked(ref string) (map[string]any, *RPCError) {
	if !botRefPattern.MatchString(ref) {
		return nil, invalidParams("invalid bot reference: " + ref)
	}
	for _, bot := range d.bots {
		if str(bot["id"]) == ref {
			return bot, nil
		}
	}
	var matches []map[string]any
	for _, bot := range d.bots {
		if str(bot["name"]) == ref {
			matches = append(matches, bot)
		}
	}
	if len(matches) == 1 {
		return matches[0], nil
	}
	if len(matches) > 1 {
		return nil, invalidParams("bot reference is ambiguous: " + ref)
	}
	return nil, rpcError(-32001, "bot_not_found", "bot not found: "+ref)
}

func rpcError(code int, kind, message string) *RPCError {
	return &RPCError{Code: code, Message: message, Data: map[string]string{"kind": kind}}
}

func invalidParams(message string) *RPCError {
	return rpcError(-32602, "invalid_params", message)
}

func str(v any) string {
	s, _ := v.(string)
	return s
}

func isBlank(text string) bool {
	return strings.TrimSpace(text) == ""
}
