package pi

import (
	"encoding/json"
	"io"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestSyncSubagentsBecomeSubagentEvents(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	feed(t, process,
		`{"type":"tool_execution_start","toolCallId":"call-sub","toolName":"subagent","args":{}}`,
		`{"type":"tool_execution_end","toolCallId":"call-sub","toolName":"subagent","result":{"content":[{"type":"text","text":"2 agents"}],"details":{"results":[`+
			`{"agent":"explore","task":"Find X","finished":true,"stopReason":"end","exitCode":0,"messages":[{"role":"assistant","content":[{"type":"text","text":"found it"}],"timestamp":1}]},`+
			`{"agent":"review","task":"Check Y","finished":true,"stopReason":"aborted","exitCode":1}]}}}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"turn.started", "tool.started", "tool.completed", "subagent.updated", "subagent.updated"})

	first, err := events[3].AsEventSubagentUpdated()
	if err != nil {
		t.Fatal(err)
	}
	if first.Subagent.Agent != "explore" || first.Subagent.Status != protocol.SubagentStatusCompleted {
		t.Fatalf("first subagent = %+v", first.Subagent)
	}
	if first.Subagent.Task == nil || *first.Subagent.Task != "Find X" {
		t.Fatalf("task = %+v", first.Subagent.Task)
	}
	if first.Subagent.Description == nil || *first.Subagent.Description != "found it" {
		t.Fatalf("description = %+v", first.Subagent.Description)
	}
	if first.Subagent.ParentToolCallId == nil || *first.Subagent.ParentToolCallId != "call-sub" {
		t.Fatalf("parentToolCallId = %+v", first.Subagent.ParentToolCallId)
	}
	if first.Subagent.ParentToolId == nil || *first.Subagent.ParentToolId != "call-sub" {
		t.Fatalf("parentToolId = %+v", first.Subagent.ParentToolId)
	}
	// Observation only: no transcript handle is promised.
	if first.Subagent.SessionFile != nil {
		t.Fatalf("sessionFile must stay unset: %+v", first.Subagent.SessionFile)
	}

	second, err := events[4].AsEventSubagentUpdated()
	if err != nil {
		t.Fatal(err)
	}
	if second.Subagent.Status != protocol.SubagentStatusAborted {
		t.Fatalf("second status = %q, want aborted", second.Subagent.Status)
	}
}

func TestAsyncSubagentWidgetIsObservedAndDeduped(t *testing.T) {
	process := newProcess("session-test", io.NopCloser(strings.NewReader("")), nopWriteCloser{}, nil)
	frame := widgetFrame(t, "w1", `{"runs":[{"id":"r1","children":[`+
		`{"kind":"step","id":"a1","agent":"explore","state":"running","task":"Find"},`+
		`{"kind":"step","id":"a2","agent":"review","state":"paused"}]}]}`)
	feed(t, process, frame)
	events := drain(process)
	assertEventTypes(t, events, []string{"subagent.updated", "subagent.updated"})
	first, err := events[0].AsEventSubagentUpdated()
	if err != nil {
		t.Fatal(err)
	}
	if first.Subagent.Status != protocol.SubagentStatusRunning || first.Subagent.Task == nil {
		t.Fatalf("running subagent = %+v", first.Subagent)
	}
	waiting, err := events[1].AsEventSubagentUpdated()
	if err != nil {
		t.Fatal(err)
	}
	// paused has no workspace enum member; it coerces to pending.
	if waiting.Subagent.Status != protocol.SubagentStatusPending {
		t.Fatalf("paused status = %q, want pending", waiting.Subagent.Status)
	}

	feed(t, process, frame)
	if repeated := drain(process); len(repeated) != 0 {
		t.Fatalf("duplicate widget emitted %d events", len(repeated))
	}

	clear := widgetFrame(t, "w2", "")
	feed(t, process, clear)
	feed(t, process, frame)
	if refreshed := drain(process); len(refreshed) != 2 {
		t.Fatalf("widget after clear emitted %d events, want 2", len(refreshed))
	}
}

func widgetFrame(t *testing.T, id, payload string) string {
	t.Helper()
	frame := map[string]interface{}{
		"type":      "extension_ui_request",
		"id":        id,
		"method":    "setWidget",
		"widgetKey": asyncSubagentWidget,
	}
	if payload != "" {
		frame["widgetLines"] = []string{asyncSubagentPrefix + payload}
	}
	raw, err := json.Marshal(frame)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}
