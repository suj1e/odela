package pi

import (
	"context"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

func TestGetStateExposesModelThinkingAndSession(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process,
		`{"id":"s1","type":"response","command":"get_state","success":true,"data":{
			"model":{"id":"claude-x","provider":"anthropic","name":"Claude X"},
			"thinkingLevel":"high",
			"isStreaming":false,
			"sessionFile":"/tmp/pi/session.jsonl",
			"sessionId":"sess-9",
			"sessionName":"work",
			"messageCount":3,
			"pendingMessageCount":1
		}}`,
	)
	state := process.State()
	if state == nil {
		t.Fatal("state is nil")
	}
	if state.Model == nil || *state.Model != "anthropic/claude-x" {
		t.Fatalf("model = %v, want anthropic/claude-x", state.Model)
	}
	if state.ThinkingLevel == nil || *state.ThinkingLevel != "high" {
		t.Fatalf("thinkingLevel = %v, want high", state.ThinkingLevel)
	}
	if state.ContextUsage != nil {
		t.Fatalf("get_state has no context usage: %+v", state.ContextUsage)
	}
	if got := process.NativeSessionFile(); got != "/tmp/pi/session.jsonl" {
		t.Fatalf("native session file = %q", got)
	}
}

func TestNativeSessionDoesNotFallBackToSessionID(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process,
		`{"id":"s1","type":"response","command":"get_state","success":true,"data":{"sessionId":"sess-only","thinkingLevel":"off"}}`,
	)
	if got := process.NativeSessionFile(); got != "" {
		t.Fatalf("native session file = %q, want empty for an id-only state", got)
	}
}

func TestSessionStatsAddsContextUsage(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process,
		`{"id":"s1","type":"response","command":"get_state","success":true,"data":{"thinkingLevel":"medium","sessionFile":"/tmp/session.jsonl"}}`,
		`{"id":"c1","type":"response","command":"get_session_stats","success":true,"data":{
			"sessionFile":"/tmp/session.jsonl",
			"contextUsage":{"tokens":60000,"contextWindow":200000,"percent":30}
		}}`,
	)
	state := process.State()
	if state == nil || state.ContextUsage == nil {
		t.Fatalf("context usage missing: %+v", state)
	}
	if state.ContextUsage.Tokens != 60000 || state.ContextUsage.ContextWindow != 200000 || state.ContextUsage.Percent != 30 {
		t.Fatalf("context usage = %+v", *state.ContextUsage)
	}

	// A later get_state refresh must not erase stats-only context usage.
	feed(t, process,
		`{"id":"s2","type":"response","command":"get_state","success":true,"data":{"thinkingLevel":"high","sessionFile":"/tmp/session.jsonl"}}`,
	)
	if state := process.State(); state.ContextUsage == nil || state.ContextUsage.Tokens != 60000 {
		t.Fatalf("context usage lost after refresh: %+v", state)
	}
}

func TestStateIgnoresNullContextUsageAfterCompaction(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process,
		`{"id":"c1","type":"response","command":"get_session_stats","success":true,"data":{"contextUsage":{"tokens":null,"contextWindow":200000,"percent":null}}}`,
	)
	if state := process.State(); state != nil && state.ContextUsage != nil {
		t.Fatalf("null context usage should stay unset: %+v", state.ContextUsage)
	}
}

func TestModelSetSuccessUpdatesState(t *testing.T) {
	process, collector := newWritableProcess(t)
	model := command(t, `{"id":"m1","type":"model.set","protocolVersion":"1","sessionId":"session-test","model":"anthropic/claude-x"}`)
	if err := process.Send(context.Background(), model); err != nil {
		t.Fatalf("model.set: %v", err)
	}
	if state := process.State(); state != nil && state.Model != nil {
		t.Fatalf("optimistic state before response: %+v", state)
	}
	feed(t, process,
		`{"id":"m1","type":"response","command":"set_model","success":true,"data":{"id":"claude-x","provider":"anthropic"}}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"session.updated"})
	updated, err := events[0].AsEventSessionUpdated()
	if err != nil {
		t.Fatal(err)
	}
	if updated.Model == nil || *updated.Model != "anthropic/claude-x" {
		t.Fatalf("session.updated model = %v", updated.Model)
	}
	if state := process.State(); state == nil || state.Model == nil || *state.Model != "anthropic/claude-x" {
		t.Fatalf("state model = %+v", state)
	}
	if frames := collector.frames(t); len(frames) != 1 || frames[0]["type"] != "set_model" {
		t.Fatalf("frames = %v", frames)
	}
}

func TestModelSetFailureKeepsState(t *testing.T) {
	process, _ := newWritableProcess(t)
	feed(t, process,
		`{"id":"s1","type":"response","command":"get_state","success":true,"data":{"model":{"id":"old","provider":"p"},"thinkingLevel":"low"}}`,
	)
	model := command(t, `{"id":"m1","type":"model.set","protocolVersion":"1","sessionId":"session-test","model":"anthropic/new"}`)
	if err := process.Send(context.Background(), model); err != nil {
		t.Fatalf("model.set: %v", err)
	}
	feed(t, process,
		`{"id":"m1","type":"response","command":"set_model","success":false,"error":"unknown model"}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"error"})
	if !strings.Contains(string(eventMustJSON(t, events[0])), "unknown model") {
		t.Fatalf("error event = %s", eventMustJSON(t, events[0]))
	}
	state := process.State()
	if state.Model == nil || *state.Model != "p/old" {
		t.Fatalf("state model = %v, want p/old", state.Model)
	}
}

func TestThinkingSetSuccessAndFailure(t *testing.T) {
	process, _ := newWritableProcess(t)
	feed(t, process,
		`{"id":"s1","type":"response","command":"get_state","success":true,"data":{"thinkingLevel":"low"}}`,
	)
	thinking := command(t, `{"id":"t1","type":"thinking.set","protocolVersion":"1","sessionId":"session-test","level":"high"}`)
	if err := process.Send(context.Background(), thinking); err != nil {
		t.Fatalf("thinking.set: %v", err)
	}
	feed(t, process, `{"id":"t1","type":"response","command":"set_thinking_level","success":true}`)
	events := drain(process)
	assertEventTypes(t, events, []string{"session.updated"})
	if state := process.State(); state.ThinkingLevel == nil || *state.ThinkingLevel != "high" {
		t.Fatalf("thinking level = %v, want high", state.ThinkingLevel)
	}

	failing := command(t, `{"id":"t2","type":"thinking.set","protocolVersion":"1","sessionId":"session-test","level":"max"}`)
	if err := process.Send(context.Background(), failing); err != nil {
		t.Fatalf("thinking.set: %v", err)
	}
	feed(t, process, `{"id":"t2","type":"response","command":"set_thinking_level","success":false,"error":"unsupported level"}`)
	events = drain(process)
	assertEventTypes(t, events, []string{"error"})
	if state := process.State(); state.ThinkingLevel == nil || *state.ThinkingLevel != "high" {
		t.Fatalf("rejected level changed state: %v", state.ThinkingLevel)
	}
}

func TestThinkingSetAutoRejectedBeforeSend(t *testing.T) {
	process, collector := newWritableProcess(t)
	auto := command(t, `{"id":"t1","type":"thinking.set","protocolVersion":"1","sessionId":"session-test","level":"auto"}`)
	if err := process.Send(context.Background(), auto); err == nil {
		t.Fatal("auto thinking level was accepted")
	}
	if frames := collector.frames(t); len(frames) != 0 {
		t.Fatalf("auto sent frames: %v", frames)
	}
}

func TestThinkingLevelChangedEvent(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process,
		`{"type":"thinking_level_changed","level":"xhigh"}`,
		`{"type":"thinking_level_changed","level":"xhigh"}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"session.updated"})
	if state := process.State(); state.ThinkingLevel == nil || *state.ThinkingLevel != "xhigh" {
		t.Fatalf("thinking level = %v", state.ThinkingLevel)
	}
}

func TestSessionRenameResponse(t *testing.T) {
	process, _ := newWritableProcess(t)
	rename := command(t, `{"id":"n1","type":"session.rename","protocolVersion":"1","sessionId":"session-test","title":"New name"}`)
	if err := process.Send(context.Background(), rename); err != nil {
		t.Fatalf("session.rename: %v", err)
	}
	feed(t, process,
		`{"id":"n1","type":"response","command":"set_session_name","success":true}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"session.updated"})
	updated, err := events[0].AsEventSessionUpdated()
	if err != nil {
		t.Fatal(err)
	}
	if updated.Title == nil || *updated.Title != "New name" {
		t.Fatalf("session.updated title = %v", updated.Title)
	}
}

func TestSessionRenameFailure(t *testing.T) {
	process, _ := newWritableProcess(t)
	rename := command(t, `{"id":"n1","type":"session.rename","protocolVersion":"1","sessionId":"session-test","title":"New name"}`)
	if err := process.Send(context.Background(), rename); err != nil {
		t.Fatalf("session.rename: %v", err)
	}
	feed(t, process,
		`{"id":"n1","type":"response","command":"set_session_name","success":false,"error":"read-only session"}`,
	)
	events := drain(process)
	assertEventTypes(t, events, []string{"error"})
	if !strings.Contains(string(eventMustJSON(t, events[0])), "set_session_name failed") {
		t.Fatalf("error event = %s", eventMustJSON(t, events[0]))
	}
}

func TestSessionInfoChangedEvent(t *testing.T) {
	process := newProcess("session-test", nopReadCloser{}, nopWriteCloser{}, nil)
	feed(t, process, `{"type":"session_info_changed","name":"renamed"}`)
	events := drain(process)
	assertEventTypes(t, events, []string{"session.updated"})
	updated, err := events[0].AsEventSessionUpdated()
	if err != nil {
		t.Fatal(err)
	}
	if updated.Title == nil || *updated.Title != "renamed" {
		t.Fatalf("title = %v", updated.Title)
	}
}

func TestAbortFailureEmitsError(t *testing.T) {
	process, _ := newWritableProcess(t)
	abort := command(t, `{"id":"a1","type":"abort","protocolVersion":"1","sessionId":"session-test"}`)
	if err := process.Send(context.Background(), abort); err != nil {
		t.Fatalf("abort: %v", err)
	}
	if !process.aborting {
		t.Fatal("abort did not mark the turn as aborting")
	}
	feed(t, process, `{"id":"a1","type":"response","command":"abort","success":false,"error":"nothing running"}`)
	events := drain(process)
	assertEventTypes(t, events, []string{"error"})
	if process.aborting {
		t.Fatal("failed abort left the turn marked aborting")
	}
}

var (
	_ harness.StateReporter         = (*Process)(nil)
	_ harness.NativeSessionReporter = (*Process)(nil)
)
