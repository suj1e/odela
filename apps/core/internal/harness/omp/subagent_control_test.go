package omp

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func drainOMPBootstrap(t *testing.T, outbound <-chan json.RawMessage) {
	t.Helper()
	for _, want := range []string{"get_state", "set_ask_dialog", "set_subagent_subscription", "get_available_commands"} {
		_ = waitFrameType(t, outbound, want)
	}
}

func commandSubagentControl(id, subagentID string, op protocol.CommandSubagentControlOp, message *string) protocol.Command {
	value := protocol.CommandSubagentControl{
		Id: id, ProtocolVersion: protocol.V1, SessionId: "s-test",
		SubagentId: subagentID, Op: op, Message: message,
		Type: protocol.CommandTypeSubagentControl,
	}
	var command protocol.Command
	if err := command.FromCommandSubagentControl(value); err != nil {
		panic(err)
	}
	return command
}

func TestSubagentCancelCommandRoundTrip(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	drainOMPBootstrap(t, outbound)

	done := make(chan error, 1)
	go func() {
		done <- process.Send(context.Background(), commandSubagentControl("sc-1", "agent-1", protocol.Cancel, nil))
	}()
	frame := waitFrameType(t, outbound, "cancel_subagent")
	if frame["subagentId"] != "agent-1" {
		t.Fatalf("cancel_subagent = %v", frame)
	}
	id, _ := frame["id"].(string)
	response := []byte(`{"id":"` + id + `","type":"response","command":"cancel_subagent","success":true,"data":{"cancelled":true}}`)
	if _, err := input.Write(append(response, '\n')); err != nil {
		t.Fatalf("feed cancel response: %v", err)
	}
	if err := <-done; err != nil {
		t.Fatalf("cancel subagent: %v", err)
	}
}

func TestSubagentSteerAndFailure(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	drainOMPBootstrap(t, outbound)

	done := make(chan error, 1)
	go func() {
		done <- process.ControlSubagent(context.Background(), "agent-1", "steer", "keep the direct path")
	}()
	frame := waitFrameType(t, outbound, "steer_subagent")
	if frame["subagentId"] != "agent-1" || frame["message"] != "keep the direct path" {
		t.Fatalf("steer_subagent = %v", frame)
	}
	id, _ := frame["id"].(string)
	response := []byte(`{"id":"` + id + `","type":"response","command":"steer_subagent","success":true}`)
	if _, err := input.Write(append(response, '\n')); err != nil {
		t.Fatalf("feed steer response: %v", err)
	}
	if err := <-done; err != nil {
		t.Fatalf("steer subagent: %v", err)
	}

	done = make(chan error, 1)
	go func() {
		done <- process.ControlSubagent(context.Background(), "agent-2", "steer", "hello")
	}()
	frame = waitFrameType(t, outbound, "steer_subagent")
	id, _ = frame["id"].(string)
	failure := []byte(`{"id":"` + id + `","type":"response","command":"steer_subagent","success":false,"error":"Subagent not running: agent-2"}`)
	if _, err := input.Write(append(failure, '\n')); err != nil {
		t.Fatalf("feed steer failure: %v", err)
	}
	err := <-done
	if err == nil || !strings.Contains(err.Error(), "Subagent not running: agent-2") {
		t.Fatalf("steer error = %v", err)
	}
}

func TestSubagentControlValidatesInput(t *testing.T) {
	process, _, outbound := newTestProcess(t, loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")[0].Frame)
	drainOMPBootstrap(t, outbound)

	if err := process.ControlSubagent(context.Background(), "", "cancel", ""); err == nil {
		t.Fatal("empty subagent id succeeded")
	}
	if err := process.ControlSubagent(context.Background(), "agent-1", "steer", "  "); err == nil {
		t.Fatal("blank steer message succeeded")
	}
	if err := process.ControlSubagent(context.Background(), "agent-1", "revive", ""); err == nil || !strings.Contains(err.Error(), "unsupported") {
		t.Fatalf("unsupported op error = %v", err)
	}
	noEvent(t, process.Events(), 50*time.Millisecond)
}

func TestGetSubagentsSnapshot(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	drainOMPBootstrap(t, outbound)

	type result struct {
		subagents []protocol.Subagent
		err       error
	}
	done := make(chan result, 1)
	go func() {
		subagents, err := process.Subagents(context.Background())
		done <- result{subagents: subagents, err: err}
	}()
	request := waitFrameType(t, outbound, "get_subagents")
	id, _ := request["id"].(string)
	response := []byte(`{"id":"` + id + `","type":"response","command":"get_subagents","success":true,"data":{"subagents":[{"id":"agent-1","index":2,"agent":"scout","agentSource":"builtin","description":"inspect","status":"completed","task":"inspect repo","assignment":"read files","sessionFile":"/tmp/child.jsonl","lastUpdate":1720000000123,"parentToolCallId":"call-parent","progress":{"currentTool":"read","currentToolArgs":"main.go","currentToolIntent":"read main","tokens":7,"contextTokens":8,"contextWindow":1000}}]}}`)
	if _, err := input.Write(append(response, '\n')); err != nil {
		t.Fatalf("feed get_subagents: %v", err)
	}
	got := <-done
	if got.err != nil || len(got.subagents) != 1 {
		t.Fatalf("get_subagents = %+v", got)
	}
	subagent := got.subagents[0]
	if subagent.Id != "agent-1" || subagent.Agent != "scout" || subagent.Status != protocol.SubagentStatusCompleted {
		t.Fatalf("subagent = %+v", subagent)
	}
	if subagent.Index == nil || *subagent.Index != 2 || subagent.Task == nil || *subagent.Task != "inspect repo" {
		t.Fatalf("subagent index/task = %+v", subagent)
	}
	if subagent.CurrentTool == nil || *subagent.CurrentTool != "read" || subagent.Tokens == nil || *subagent.Tokens != 7 {
		t.Fatalf("subagent progress = %+v", subagent)
	}
	if subagent.ParentToolId == nil || !strings.HasPrefix(*subagent.ParentToolId, "tool-") {
		t.Fatalf("parent tool = %+v", subagent.ParentToolId)
	}
	if subagent.UpdatedAt.UnixMilli() != 1720000000123 {
		t.Fatalf("updatedAt = %s", subagent.UpdatedAt)
	}
}

func TestGetSubagentsFailure(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	drainOMPBootstrap(t, outbound)

	done := make(chan error, 1)
	go func() {
		_, err := process.Subagents(context.Background())
		done <- err
	}()
	request := waitFrameType(t, outbound, "get_subagents")
	id, _ := request["id"].(string)
	failure := []byte(`{"id":"` + id + `","type":"response","command":"get_subagents","success":false,"error":"subagents unavailable"}`)
	if _, err := input.Write(append(failure, '\n')); err != nil {
		t.Fatalf("feed get_subagents failure: %v", err)
	}
	err := <-done
	if err == nil || !strings.Contains(err.Error(), "subagents unavailable") {
		t.Fatalf("get_subagents error = %v", err)
	}
}
