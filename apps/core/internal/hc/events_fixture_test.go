package hc

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestRealHCEventFixturePayloads(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("testdata", "real_events.ndjson"))
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	counts := map[string]int{}
	var createdData json.RawMessage
	var finishedData json.RawMessage
	var statusSamples []json.RawMessage
	var sawNullStatus bool
	var sawActiveStatus bool
	var subscribeSnapshot SubscribeResult
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		if snap, done, snapErr := parseSubscribeLine([]byte(line)); snapErr == nil && done {
			subscribeSnapshot = snap
			continue
		}
		ev, ok, err := parseEventLine([]byte(line))
		if err != nil {
			t.Fatalf("parse fixture event line: %v (%s)", err, line)
		}
		if !ok {
			continue
		}
		counts[ev.Type]++
		if ev.Type == "created" && len(createdData) == 0 {
			createdData = ev.Data
		}
		if ev.Type == "finished" {
			finishedData = ev.Data
		}
		if ev.Type == "status" {
			statusSamples = append(statusSamples, ev.Data)
		}
	}
	if subscribeSnapshot.Seq == 0 {
		t.Fatal("fixture missing official subscribe result")
	}
	for _, want := range []string{"created", "status", "finished", "removed"} {
		if counts[want] == 0 {
			t.Fatalf("fixture missing %s event: %v", want, counts)
		}
	}
	for _, ignored := range []string{"title", "turn", "foreground"} {
		if handledEventType(ignored) {
			t.Fatalf("event type %s must be ignored", ignored)
		}
	}
	for _, handled := range []string{"status", "created", "finished", "removed"} {
		if !handledEventType(handled) {
			t.Fatalf("event type %s must be handled", handled)
		}
	}

	var created Terminal
	if err := json.Unmarshal(createdData, &created); err != nil {
		t.Fatalf("created data is not a Terminal: %v (%s)", err, createdData)
	}
	if created.Address == "" || created.Name == "" || created.State != "live" {
		t.Fatalf("created terminal payload = %+v", created)
	}
	var finished map[string]any
	if err := json.Unmarshal(finishedData, &finished); err != nil || finished["reason"] == nil {
		t.Fatalf("finished data = %s, err=%v", finishedData, err)
	}
	for _, raw := range statusSamples {
		var payload struct {
			Status   *Status `json:"status"`
			StatusMs uint64  `json:"status_ms"`
			Reported bool    `json:"reported"`
		}
		if err := json.Unmarshal(raw, &payload); err != nil {
			t.Fatalf("status data = %s, err=%v", raw, err)
		}
		if !payload.Reported {
			t.Fatalf("status event reported=false: %s", raw)
		}
		if payload.Status == nil {
			sawNullStatus = true
			continue
		}
		if _, ok := mapStatusForTest(payload.Status.State); !ok {
			t.Fatalf("status event state not one of five: %+v", payload.Status)
		}
		sawActiveStatus = true
	}
	if !sawNullStatus || !sawActiveStatus {
		t.Fatalf("fixture status samples missing active/null: active=%v null=%v", sawActiveStatus, sawNullStatus)
	}
}

func mapStatusForTest(state string) (string, bool) {
	switch state {
	case "idle", "working", "done", "blocked", "error":
		return state, true
	default:
		return "", false
	}
}
