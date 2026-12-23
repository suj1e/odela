package fakehc

import (
	"encoding/json"
	"fmt"
)

type runParams struct {
	Argv          []string          `json:"argv"`
	Name          string            `json:"name"`
	Cwd           string            `json:"cwd"`
	Env           map[string]string `json:"env"`
	Labels        map[string]string `json:"labels"`
	NoParent      bool              `json:"no_parent"`
	OutliveParent bool              `json:"outlive_parent"`
	NoNotify      bool              `json:"no_notify"`
}

type sendParams struct {
	Terminal string `json:"terminal"`
	Text     string `json:"text"`
}

type refParams struct {
	Terminal string `json:"terminal"`
}

type listParams struct {
	All    bool              `json:"all"`
	Labels map[string]string `json:"labels"`
}

type subscribeParams struct {
	Labels   map[string]string `json:"labels"`
	Terminal string            `json:"terminal"`
}

func statusObject(status string) any {
	if status == "" {
		return nil
	}
	return map[string]any{"app": "pi", "state": status}
}

func terminalResult(id string, t *Terminal) map[string]any {
	return map[string]any{
		"address": id,
		"name":    t.Name,
		"cwd":     t.Cwd,
		"argv":    copyStrings(t.Argv),
		"labels":  copyMap(t.Labels),
		"state":   t.State,
		"status":  statusObject(t.Status),
	}
}

func fakeRun(st *State, raw json.RawMessage) (any, *rpcError) {
	var params runParams
	if err := json.Unmarshal(raw, &params); err != nil || len(params.Argv) == 0 || params.Name == "" || params.Cwd == "" {
		return nil, apiError(-32602, "invalid_params", "terminal.run requires argv, name and cwd")
	}
	st.Calls = append(st.Calls, Call{Method: "terminal.run", Name: params.Name})
	for _, t := range st.Terminals {
		if t.State == "live" && t.Name == params.Name {
			return nil, apiError(-32000, "name_taken", "name "+params.Name+" is taken")
		}
	}
	id := fmt.Sprintf("t%d", st.Next)
	st.Next++
	st.Terminals[id] = &Terminal{
		Name:          params.Name,
		Cwd:           params.Cwd,
		Argv:          copyStrings(params.Argv),
		Env:           copyMap(params.Env),
		Labels:        copyMap(params.Labels),
		State:         "live",
		Status:        "idle",
		NoParent:      params.NoParent,
		OutliveParent: params.OutliveParent,
		NoNotify:      params.NoNotify,
	}
	return terminalResult(id, st.Terminals[id]), nil
}

func fakeSend(st *State, raw json.RawMessage) (any, *rpcError) {
	var params sendParams
	if err := json.Unmarshal(raw, &params); err != nil || params.Terminal == "" {
		return nil, apiError(-32602, "invalid_params", "terminal.send requires terminal and text")
	}
	st.Calls = append(st.Calls, Call{Method: "terminal.send", Terminal: params.Terminal, Text: params.Text})
	_, term := findTerminal(st, params.Terminal)
	if term == nil {
		return nil, apiError(-32000, "not_found", "no terminal "+params.Terminal)
	}
	if term.State != "live" {
		return nil, apiError(-32000, "finished", "terminal finished")
	}
	if term.Status == "blocked" {
		return nil, apiError(-32000, "blocked", "program is blocked")
	}
	term.Sent = append(term.Sent, params.Text)
	var status any
	if term.Status != "" {
		status = term.Status
	}
	return map[string]any{"started": true, "status": status, "turn": 1}, nil
}

func fakeGet(st *State, raw json.RawMessage) (any, *rpcError) {
	var params refParams
	if err := json.Unmarshal(raw, &params); err != nil || params.Terminal == "" {
		return nil, apiError(-32602, "invalid_params", "terminal.get requires terminal")
	}
	st.Calls = append(st.Calls, Call{Method: "terminal.get", Terminal: params.Terminal})
	id, term := findTerminal(st, params.Terminal)
	if term == nil {
		return nil, apiError(-32000, "not_found", "no terminal "+params.Terminal)
	}
	return terminalResult(id, term), nil
}

func fakeList(st *State, raw json.RawMessage) (any, *rpcError) {
	var params listParams
	_ = json.Unmarshal(raw, &params)
	st.Calls = append(st.Calls, Call{Method: "terminal.list"})
	if st.FailList {
		return nil, apiError(-32000, "unavailable", "terminal.list unavailable")
	}
	terminals := []any{}
	hidden := 0
	for _, id := range sortedTerminalIDs(st) {
		term := st.Terminals[id]
		if !params.All && term.State != "live" {
			hidden++
			continue
		}
		if !matchesLabels(term.Labels, params.Labels) {
			if params.All || term.State == "live" {
				hidden++
			}
			continue
		}
		terminals = append(terminals, terminalResult(id, term))
	}
	return map[string]any{"terminals": terminals, "hidden_finished": hidden, "machines": []any{}}, nil
}

func fakeKill(st *State, raw json.RawMessage) (any, *rpcError) {
	var params refParams
	if err := json.Unmarshal(raw, &params); err != nil || params.Terminal == "" {
		return nil, apiError(-32602, "invalid_params", "terminal.kill requires terminal")
	}
	st.Calls = append(st.Calls, Call{Method: "terminal.kill", Terminal: params.Terminal})
	id, term := findTerminal(st, params.Terminal)
	if term == nil {
		return nil, apiError(-32000, "not_found", "no terminal "+params.Terminal)
	}
	term.State = "finished"
	term.Status = ""
	return terminalResult(id, term), nil
}

func fakeRm(st *State, raw json.RawMessage) (any, *rpcError) {
	var params refParams
	if err := json.Unmarshal(raw, &params); err != nil || params.Terminal == "" {
		return nil, apiError(-32602, "invalid_params", "terminal.rm requires terminal")
	}
	st.Calls = append(st.Calls, Call{Method: "terminal.rm", Terminal: params.Terminal})
	id, term := findTerminal(st, params.Terminal)
	if term == nil {
		return nil, apiError(-32000, "not_found", "no terminal "+params.Terminal)
	}
	if term.State == "live" {
		return nil, apiError(-32000, "live", "terminal is live")
	}
	delete(st.Terminals, id)
	return map[string]any{"removed": id}, nil
}

func fakeSubscribe(st *State, raw json.RawMessage) (*watchSpec, any, *rpcError) {
	var params subscribeParams
	_ = json.Unmarshal(raw, &params)
	st.Calls = append(st.Calls, Call{Method: "events.subscribe", Terminal: params.Terminal})
	st.SubscribeCount++
	prev := map[string]*Terminal{}
	snapshot := []any{}
	for _, id := range sortedTerminalIDs(st) {
		term := st.Terminals[id]
		if term.State != "live" {
			continue
		}
		if params.Terminal != "" && params.Terminal != id && params.Terminal != term.Name {
			continue
		}
		if !matchesLabels(term.Labels, params.Labels) {
			continue
		}
		copied := *term
		copied.Argv = copyStrings(term.Argv)
		copied.Labels = copyMap(term.Labels)
		copied.Sent = nil
		prev[id] = &copied
		snapshot = append(snapshot, terminalResult(id, term))
	}
	spec := &watchSpec{labels: params.Labels, terminal: params.Terminal, prev: prev}
	return spec, map[string]any{"channel": nil, "seq": st.Seq, "terminals": snapshot}, nil
}
