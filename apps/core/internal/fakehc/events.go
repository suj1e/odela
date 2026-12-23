package fakehc

import (
	"encoding/json"
	"os"
	"time"
)

// watchEvents polls the shared fake state and emits official event
// notifications for matching terminals. It returns when DropWatchers fires.
func watchEvents(statePath string, spec *watchSpec) {
	lastBeat := time.Now()
	for {
		timeSleep()
		drop, lines, heartbeatStop := tickEvents(statePath, spec)
		for _, line := range lines {
			_ = writeLine([]byte(line))
		}
		if drop {
			os.Exit(1)
		}
		if !heartbeatStop && time.Since(lastBeat) >= 20*time.Millisecond {
			_ = writeLine([]byte(`{"jsonrpc":"2.0","method":"heartbeat","params":{}}`))
			lastBeat = time.Now()
		}
	}
}

const eventPollInterval = 10 * time.Millisecond

func timeSleep() {
	// Kept as a function so tests cannot accidentally optimize it away.
	sleep(eventPollInterval)
}

func sleep(d time.Duration) {
	<-time.After(d)
}

func eventLine(terminal, typ string, seq uint64, data any) string {
	params := map[string]any{"seq": seq, "type": typ, "data": data}
	if terminal != "" {
		params["terminal"] = terminal
	}
	line, _ := json.Marshal(map[string]any{
		"jsonrpc": "2.0",
		"method":  "event",
		"params":  params,
	})
	return string(line)
}

func statusEventLine(terminal, status string, seq uint64) string {
	data := map[string]any{
		"status":    statusObject(status),
		"status_ms": 1,
		"reported":  true,
		"records":   map[string]any{},
	}
	return eventLine(terminal, "status", seq, data)
}

func tickEvents(statePath string, spec *watchSpec) (bool, []string, bool) {
	drop := false
	var lines []string
	heartbeatStop := false
	_ = WithStateConditional(statePath, func(st *State) (bool, error) {
		heartbeatStop = st.StopHeartbeat
		if st.DropWatchers > 0 {
			st.DropWatchers--
			drop = true
			return true, nil
		}
		if st.MissedPulse > 0 {
			st.MissedPulse--
			st.Seq++
			lines = append(lines, eventLine("", "missed", st.Seq, map[string]any{}))
			return true, nil
		}
		changed := false
		if st.SeqJump > 0 {
			st.Seq += uint64(st.SeqJump)
			st.SeqJump = 0
			changed = true
		}
		current := map[string]*Terminal{}
		for _, id := range sortedTerminalIDs(st) {
			term := st.Terminals[id]
			if term.State != "live" {
				continue
			}
			if spec.terminal != "" && spec.terminal != id && spec.terminal != term.Name {
				continue
			}
			if !matchesLabels(term.Labels, spec.labels) {
				continue
			}
			copied := *term
			copied.Argv = copyStrings(term.Argv)
			copied.Labels = copyMap(term.Labels)
			copied.Sent = nil
			current[id] = &copied
		}
		for _, id := range sortedIDs(spec.prev) {
			old := spec.prev[id]
			cur, ok := current[id]
			if !ok {
				changed = true
				if raw, exists := st.Terminals[id]; exists && old.State == "live" && raw.State != "live" {
					st.Seq++
					lines = append(lines, statusEventLine(id, "", st.Seq))
					st.Seq++
					lines = append(lines, eventLine(id, "finished", st.Seq, map[string]any{"exit_code": 0, "reason": "killed"}))
				} else {
					st.Seq++
					lines = append(lines, eventLine(id, "removed", st.Seq, map[string]any{}))
				}
				continue
			}
			if old.Status != cur.Status {
				changed = true
				st.Seq++
				lines = append(lines, statusEventLine(id, cur.Status, st.Seq))
			}
		}
		for _, id := range sortedIDs(current) {
			if _, existed := spec.prev[id]; !existed {
				changed = true
				st.Seq++
				lines = append(lines, eventLine(id, "created", st.Seq, terminalResult(id, current[id])))
			}
		}
		spec.prev = current
		return changed, nil
	})
	return drop, lines, heartbeatStop
}

func sortedIDs(m map[string]*Terminal) []string {
	ids := make([]string, 0, len(m))
	for id := range m {
		ids = append(ids, id)
	}
	sortStrings(ids)
	return ids
}

func sortStrings(s []string) {
	for i := 1; i < len(s); i++ {
		for j := i; j > 0 && s[j] < s[j-1]; j-- {
			s[j], s[j-1] = s[j-1], s[j]
		}
	}
}
