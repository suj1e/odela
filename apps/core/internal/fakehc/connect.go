package fakehc

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"sync"
	"time"
)

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params"`
}

type rpcError struct {
	Code    int             `json:"code"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

type errData struct {
	Kind string `json:"kind"`
}

func apiError(code int, kind, message string) *rpcError {
	data, _ := json.Marshal(errData{Kind: kind})
	return &rpcError{Code: code, Message: message, Data: data}
}

var stdoutMu sync.Mutex

func writeLine(payload []byte) error {
	stdoutMu.Lock()
	defer stdoutMu.Unlock()
	_, err := os.Stdout.Write(append(payload, '\n'))
	return err
}

func writeResponse(id json.RawMessage, result any, apiErr *rpcError) error {
	if len(id) == 0 {
		id = json.RawMessage("null")
	}
	resp := rpcResponse{JSONRPC: "2.0", ID: id}
	if apiErr != nil {
		resp.Error = apiErr
	} else {
		resp.Result = result
	}
	line, err := json.Marshal(resp)
	if err != nil {
		return err
	}
	return writeLine(line)
}

// RunIfRequested dispatches to the fake hc connect server when the test
// process was spawned as hc (ODELA_FAKE_HC=1).
func RunIfRequested() (int, bool) {
	if os.Getenv("ODELA_FAKE_HC") != "1" {
		return 0, false
	}
	statePath := os.Getenv("ODELA_FAKE_HC_STATE")
	if statePath == "" {
		fmt.Println(`{"jsonrpc":"2.0","id":null,"error":{"code":-32603,"message":"ODELA_FAKE_HC_STATE missing","data":{"kind":"config"}}}`)
		return 2, true
	}
	if len(os.Args) < 2 || os.Args[1] != "connect" {
		fmt.Println(`{"jsonrpc":"2.0","id":null,"error":{"code":-32601,"message":"fake hc only serves connect","data":{"kind":"invalid_params"}}}`)
		return 2, true
	}
	return RunConnect(statePath), true
}

// RunConnect serves line-delimited JSON-RPC over stdin/stdout.
func RunConnect(statePath string) int {
	_ = WithState(statePath, func(st *State) error {
		st.ConnectCount++
		return nil
	})
	reader := bufio.NewReader(os.Stdin)
	for {
		line, err := reader.ReadBytes('\n')
		trimmed := bytes.TrimSpace(line)
		if len(trimmed) > 0 {
			var probe struct {
				Method string `json:"method"`
			}
			isSubscribe := json.Unmarshal(trimmed, &probe) == nil && probe.Method == "events.subscribe"
			if isSubscribe {
				if handleConnectLine(statePath, trimmed) {
					return 1
				}
			} else {
				payload := append([]byte{}, trimmed...)
				go func() {
					if handleConnectLine(statePath, payload) {
						os.Exit(1)
					}
				}()
			}
		}
		if err != nil {
			return 0
		}
	}
}

type watchSpec struct {
	labels   map[string]string
	terminal string
	prev     map[string]*Terminal
}

func handleConnectLine(statePath string, line []byte) bool {
	var req rpcRequest
	if err := json.Unmarshal(line, &req); err != nil {
		_ = writeResponse(nil, nil, apiError(-32700, "parse_error", "invalid JSON"))
		return false
	}
	if req.JSONRPC != "2.0" || req.Method == "" {
		_ = writeResponse(req.ID, nil, apiError(-32600, "invalid_request", "invalid JSON-RPC request"))
		return false
	}
	if req.Method != "events.subscribe" {
		drop := false
		_ = WithStateConditional(statePath, func(st *State) (bool, error) {
			if st.DropRequestConn > 0 {
				st.DropRequestConn--
				drop = true
				return true, nil
			}
			return false, nil
		})
		if drop {
			return true
		}
	}
	watch, result, apiErr := execute(statePath, &req)
	if apiErr != nil {
		_ = writeResponse(req.ID, nil, apiErr)
		return false
	}
	if req.Method == "terminal.send" {
		sleepIfConfigured(req.Params)
	}
	if err := writeResponse(req.ID, result, nil); err != nil {
		return true
	}
	if watch != nil {
		watchEvents(statePath, watch)
		return false
	}
	return false
}

func sleepIfConfigured(raw json.RawMessage) {
	ref := os.Getenv("ODELA_FAKE_HC_SLEEP_REF")
	if ref == "" {
		return
	}
	var params struct {
		Terminal string `json:"terminal"`
	}
	if json.Unmarshal(raw, &params) == nil && params.Terminal == ref {
		time.Sleep(400 * time.Millisecond)
	}
}

func execute(statePath string, req *rpcRequest) (*watchSpec, any, *rpcError) {
	var result any
	var apiErr *rpcError
	var watch *watchSpec
	err := WithState(statePath, func(st *State) error {
		switch req.Method {
		case "terminal.run":
			result, apiErr = fakeRun(st, req.Params)
		case "terminal.send":
			result, apiErr = fakeSend(st, req.Params)
		case "terminal.get":
			result, apiErr = fakeGet(st, req.Params)
		case "terminal.list":
			result, apiErr = fakeList(st, req.Params)
		case "terminal.kill":
			result, apiErr = fakeKill(st, req.Params)
		case "terminal.rm":
			result, apiErr = fakeRm(st, req.Params)
		case "events.subscribe":
			watch, result, apiErr = fakeSubscribe(st, req.Params)
		default:
			apiErr = apiError(-32601, "method_not_found", "method not found: "+req.Method)
		}
		return nil
	})
	if err != nil {
		return nil, nil, apiError(-32603, "internal", err.Error())
	}
	return watch, result, apiErr
}
