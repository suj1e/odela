package hc

import (
	"encoding/json"
	"fmt"
)

// parseEventLine parses one `method:event` notification. Other notification
// methods (heartbeat etc.) are ignored with ok=false.
func parseEventLine(line []byte) (Event, bool, error) {
	var env struct {
		JSONRPC string          `json:"jsonrpc"`
		Method  string          `json:"method"`
		Params  json.RawMessage `json:"params"`
		Error   *rpcError       `json:"error"`
	}
	if err := json.Unmarshal(line, &env); err != nil {
		return Event{}, false, fmt.Errorf("hc events: invalid JSON line: %w", err)
	}
	if env.Error != nil {
		return Event{}, false, newAPIError(MethodEventsSubscribe, env.Error)
	}
	if env.Method == "missed" {
		return Event{Type: "missed"}, true, nil
	}
	if env.Method != "event" {
		return Event{}, false, nil
	}
	var ev Event
	if err := json.Unmarshal(env.Params, &ev); err != nil {
		return Event{}, false, fmt.Errorf("hc events: decode event params: %w", err)
	}
	return ev, true, nil
}
