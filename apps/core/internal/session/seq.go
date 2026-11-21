package session

import (
	"encoding/json"
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// stamp assigns the core-owned session id and monotonic seq to an event
// produced by an adapter. Adapters never choose global ordering.
func stamp(event protocol.Event, sessionID string, seq int) (protocol.Event, error) {
	raw, err := event.MarshalJSON()
	if err != nil {
		return protocol.Event{}, err
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil {
		return protocol.Event{}, err
	}
	if fields["type"] == nil {
		return protocol.Event{}, fmt.Errorf("session: event has no type")
	}
	encodedSeq, err := json.Marshal(seq)
	if err != nil {
		return protocol.Event{}, err
	}
	encodedID, err := json.Marshal(sessionID)
	if err != nil {
		return protocol.Event{}, err
	}
	fields["seq"] = encodedSeq
	fields["sessionId"] = encodedID
	stamped, err := json.Marshal(fields)
	if err != nil {
		return protocol.Event{}, err
	}
	var result protocol.Event
	if err := result.UnmarshalJSON(stamped); err != nil {
		return protocol.Event{}, err
	}
	return result, nil
}
