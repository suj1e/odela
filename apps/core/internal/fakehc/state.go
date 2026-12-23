// Package fakehc is a test-only fake of the official `hc connect` JSON-RPC
// 2.0 protocol. It is imported only by tests (TestMain dispatch).
package fakehc

import (
	"encoding/json"
	"errors"
	"os"
	"sort"
	"time"
)

// Terminal is the subset of official Terminal state the fake tracks.
type Terminal struct {
	Name          string            `json:"name"`
	Cwd           string            `json:"cwd"`
	Argv          []string          `json:"argv"`
	Env           map[string]string `json:"env,omitempty"`
	Labels        map[string]string `json:"labels,omitempty"`
	State         string            `json:"state"`
	Status        string            `json:"status"`
	Sent          []string          `json:"sent,omitempty"`
	NoParent      bool              `json:"no_parent,omitempty"`
	OutliveParent bool              `json:"outlive_parent,omitempty"`
	NoNotify      bool              `json:"no_notify,omitempty"`
}

// Call records one JSON-RPC method invocation for assertions.
type Call struct {
	Method   string `json:"method"`
	Terminal string `json:"terminal,omitempty"`
	Name     string `json:"name,omitempty"`
	Text     string `json:"text,omitempty"`
}

// State is shared on disk by all fake `hc connect` processes.
type State struct {
	Next            int                  `json:"next"`
	Seq             uint64               `json:"seq"`
	Terminals       map[string]*Terminal `json:"terminals"`
	Calls           []Call               `json:"calls"`
	SubscribeCount  int                  `json:"subscribe_count"`
	DropWatchers    int                  `json:"drop_watchers,omitempty"`
	MissedPulse     int                  `json:"missed_pulse,omitempty"`
	DropRequestConn int                  `json:"drop_request_conn,omitempty"`
	ConnectCount    int                  `json:"connect_count"`
	StopHeartbeat   bool                 `json:"stop_heartbeat,omitempty"`
	FailList        bool                 `json:"fail_list,omitempty"`
	SeqJump         int                  `json:"seq_jump,omitempty"`
}

// ReadState returns a locked deep copy of the fake state.
func ReadState(statePath string) (State, error) {
	unlock, err := lockState(statePath)
	if err != nil {
		return State{}, err
	}
	defer unlock()
	st := Load(statePath)
	out := st
	out.Terminals = make(map[string]*Terminal, len(st.Terminals))
	for id, t := range st.Terminals {
		copied := *t
		copied.Argv = copyStrings(t.Argv)
		copied.Env = copyMap(t.Env)
		copied.Labels = copyMap(t.Labels)
		copied.Sent = copyStrings(t.Sent)
		out.Terminals[id] = &copied
	}
	out.Calls = append([]Call{}, st.Calls...)
	return out, nil
}

func lockPath(statePath string) string { return statePath + ".lock" }

func lockState(statePath string) (func(), error) {
	path := lockPath(statePath)
	deadline := time.Now().Add(10 * time.Second)
	for {
		f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
		if err == nil {
			_ = f.Close()
			return func() { _ = os.Remove(path) }, nil
		}
		if info, statErr := os.Stat(path); statErr == nil && time.Since(info.ModTime()) > 500*time.Millisecond {
			_ = os.Remove(path)
			continue
		}
		if time.Now().After(deadline) {
			if err != nil {
				return nil, err
			}
			return nil, errors.New("fake hc lock timeout")
		}
		time.Sleep(2 * time.Millisecond)
	}
}

// Load reads the fake state without locking (callers use WithState helpers).
func Load(statePath string) State {
	st := State{Next: 1, Seq: 1, Terminals: map[string]*Terminal{}}
	data, err := os.ReadFile(statePath)
	if err == nil {
		_ = json.Unmarshal(data, &st)
	}
	if st.Terminals == nil {
		st.Terminals = map[string]*Terminal{}
	}
	if st.Next < 1 {
		st.Next = 1
	}
	if st.Seq < 1 {
		st.Seq = 1
	}
	return st
}

// Save writes the fake state.
func Save(statePath string, st State) error {
	data, err := json.Marshal(st)
	if err != nil {
		return err
	}
	return os.WriteFile(statePath, data, 0o644)
}

// WithState runs fn under the fake state lock and persists the result.
func WithState(statePath string, fn func(*State) error) error {
	return WithStateConditional(statePath, func(st *State) (bool, error) {
		if err := fn(st); err != nil {
			return false, err
		}
		return true, nil
	})
}

// WithStateConditional persists only when fn reports changed.
func WithStateConditional(statePath string, fn func(*State) (bool, error)) error {
	unlock, err := lockState(statePath)
	if err != nil {
		return err
	}
	defer unlock()
	st := Load(statePath)
	changed, err := fn(&st)
	if err != nil {
		return err
	}
	if changed {
		return Save(statePath, st)
	}
	return nil
}

func copyStrings(in []string) []string {
	if len(in) == 0 {
		return nil
	}
	return append([]string{}, in...)
}

func copyMap(in map[string]string) map[string]string {
	if len(in) == 0 {
		return nil
	}
	out := make(map[string]string, len(in))
	for k, v := range in {
		out[k] = v
	}
	return out
}

func sortedTerminalIDs(st *State) []string {
	ids := make([]string, 0, len(st.Terminals))
	for id := range st.Terminals {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	return ids
}

func matchesLabels(have, want map[string]string) bool {
	for k, v := range want {
		if have[k] != v {
			return false
		}
	}
	return true
}

func findTerminal(st *State, ref string) (string, *Terminal) {
	if t, ok := st.Terminals[ref]; ok {
		return ref, t
	}
	for _, id := range sortedTerminalIDs(st) {
		if st.Terminals[id].Name == ref {
			return id, st.Terminals[id]
		}
	}
	return "", nil
}
