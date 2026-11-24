package omp

import (
	"context"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func commandGoal(id, sessionID string, op protocol.CommandGoalOp, objective *string, budget *int) protocol.Command {
	value := protocol.CommandGoal{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Op:              op,
		Objective:       objective,
		TokenBudget:     budget,
		Type:            protocol.CommandTypeGoal,
	}
	var command protocol.Command
	if err := command.FromCommandGoal(value); err != nil {
		panic(err)
	}
	return command
}

func TestSendGoalEncodesEveryOp(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, _, outbound := newTestProcess(t, lines[0].Frame)
	objective := "Ship P1 parity"
	budget := 200000

	cases := []struct {
		op            protocol.CommandGoalOp
		objective     *string
		budget        *int
		wantBudget    bool
		wantObjective bool
	}{
		{op: protocol.GoalOpGet},
		{op: protocol.GoalOpCreate, objective: &objective, budget: &budget, wantBudget: true, wantObjective: true},
		{op: protocol.GoalOpResume},
		{op: protocol.GoalOpPause},
		{op: protocol.GoalOpDrop},
	}
	for _, tc := range cases {
		id := "goal-" + string(tc.op)
		if err := process.Send(context.Background(), commandGoal(id, "s-test", tc.op, tc.objective, tc.budget)); err != nil {
			t.Fatalf("send %s: %v", tc.op, err)
		}
		sent := waitFrameType(t, outbound, "goal")
		if sent["id"] != id || sent["op"] != string(tc.op) {
			t.Fatalf("goal frame = %v, want id %q op %q", sent, id, tc.op)
		}
		gotObjective, hasObjective := sent["objective"]
		if hasObjective != tc.wantObjective {
			t.Fatalf("%s objective present = %v, want %v", tc.op, hasObjective, tc.wantObjective)
		}
		if tc.wantObjective && gotObjective != objective {
			t.Fatalf("%s objective = %v", tc.op, gotObjective)
		}
		gotBudget, hasBudget := sent["token_budget"]
		if hasBudget != tc.wantBudget {
			t.Fatalf("%s token_budget present = %v, want %v", tc.op, hasBudget, tc.wantBudget)
		}
		if tc.wantBudget && gotBudget != float64(budget) {
			t.Fatalf("%s token_budget = %v", tc.op, gotBudget)
		}
	}
}

func TestGoalUpdatedNormalizesGoalAndState(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, _ := newTestProcess(t, lines[0].Frame)

	feedLine(t, input, `{"type":"goal_updated","goal":{"id":"goal-1","objective":"Ship P1 parity","status":"budget-limited","tokenBudget":200000,"tokensUsed":1500,"timeUsedSeconds":42,"createdAt":1700000000123,"updatedAt":1700000000456},"state":{"enabled":true,"mode":"exiting","reason":"completed","goal":{"id":"goal-1","objective":"Ship P1 parity","status":"budget-limited","tokenBudget":200000,"tokensUsed":1500,"timeUsedSeconds":42,"createdAt":1700000000123,"updatedAt":1700000000456}}}`)

	event := nextEvent(t, process.Events())
	if eventType(t, event) != "goal.updated" {
		t.Fatalf("event type = %q", eventType(t, event))
	}
	updated, err := event.AsEventGoalUpdated()
	if err != nil {
		t.Fatalf("decode goal.updated: %v", err)
	}
	if updated.SessionId != "s-test" {
		t.Fatalf("session = %q", updated.SessionId)
	}
	if updated.Goal == nil || updated.State == nil {
		t.Fatalf("goal/state missing: %+v", updated)
	}
	goal := *updated.Goal
	if goal.Id != "goal-1" || goal.Objective != "Ship P1 parity" || goal.Status != protocol.GoalStatusBudgetLimited {
		t.Fatalf("goal = %+v", goal)
	}
	if goal.TokenBudget == nil || *goal.TokenBudget != 200000 || goal.TokensUsed != 1500 {
		t.Fatalf("goal budget = %+v", goal)
	}
	if goal.TimeUsedSeconds != 42 {
		t.Fatalf("time used = %v", goal.TimeUsedSeconds)
	}
	if !goal.CreatedAt.Equal(time.UnixMilli(1700000000123).UTC()) || goal.CreatedAt.Location() != time.UTC {
		t.Fatalf("createdAt = %v", goal.CreatedAt)
	}
	if !goal.UpdatedAt.Equal(time.UnixMilli(1700000000456).UTC()) || goal.UpdatedAt.Location() != time.UTC {
		t.Fatalf("updatedAt = %v", goal.UpdatedAt)
	}
	state := *updated.State
	if !state.Enabled || state.Mode != protocol.GoalModeExiting || state.Reason == nil || *state.Reason != protocol.GoalModeReasonCompleted {
		t.Fatalf("state = %+v", state)
	}
	if state.Goal.Id != goal.Id || state.Goal.Status != goal.Status {
		t.Fatalf("state goal = %+v", state.Goal)
	}
}

func TestGoalUpdatedAllowsNullGoalAndState(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, _ := newTestProcess(t, lines[0].Frame)

	feedLine(t, input, `{"type":"goal_updated","goal":null,"state":null}`)
	event := nextEvent(t, process.Events())
	updated, err := event.AsEventGoalUpdated()
	if err != nil {
		t.Fatalf("decode goal.updated: %v", err)
	}
	if updated.Goal != nil || updated.State != nil {
		t.Fatalf("goal/state = %+v, want both nil", updated)
	}
}

func TestGoalResponseEmitsUpdate(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	// `get` has no accompanying goal_updated frame, so the response answers it.
	if err := process.Send(context.Background(), commandGoal("goal-get", "s-test", protocol.GoalOpGet, nil, nil)); err != nil {
		t.Fatalf("send get: %v", err)
	}
	_ = waitFrameType(t, outbound, "goal")
	feedLine(t, input, `{"id":"goal-get","type":"response","command":"goal","success":true,"data":{"goal":{"id":"goal-9","objective":"Read it","status":"paused","tokensUsed":3,"timeUsedSeconds":1.5,"createdAt":1700000000000,"updatedAt":1700000001000},"state":{"enabled":false,"mode":"active","goal":{"id":"goal-9","objective":"Read it","status":"paused","tokensUsed":3,"timeUsedSeconds":1.5,"createdAt":1700000000000,"updatedAt":1700000001000}}}}`)

	event := nextEvent(t, process.Events())
	updated, err := event.AsEventGoalUpdated()
	if err != nil {
		t.Fatalf("decode goal.updated: %v", err)
	}
	if updated.Goal == nil || updated.Goal.Id != "goal-9" || updated.Goal.Status != protocol.GoalStatusPaused {
		t.Fatalf("goal = %+v", updated.Goal)
	}
	if updated.Goal.TokenBudget != nil {
		t.Fatalf("unexpected token budget: %v", *updated.Goal.TokenBudget)
	}
	if updated.State == nil || updated.State.Enabled || updated.State.Goal.Id != "goal-9" {
		t.Fatalf("state = %+v", updated.State)
	}
}

func TestGoalFailuresBecomeWorkspaceErrors(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)
	objective := "Ship P1 parity"

	if err := process.Send(context.Background(), commandGoal("goal-fail", "s-test", protocol.GoalOpCreate, &objective, nil)); err != nil {
		t.Fatalf("send create: %v", err)
	}
	_ = waitFrameType(t, outbound, "goal")
	feedLine(t, input, `{"id":"goal-fail","type":"response","command":"goal","success":false,"error":"A goal is already active. Drop it before creating another."}`)

	event := nextEvent(t, process.Events())
	failure, err := event.AsEventError()
	if err != nil {
		t.Fatalf("decode error: %v", err)
	}
	if failure.Error.Code != protocol.ErrorCodeInternal {
		t.Fatalf("error code = %q", failure.Error.Code)
	}
	if failure.Error.Message != "OMP goal failed: A goal is already active. Drop it before creating another." {
		t.Fatalf("message = %q", failure.Error.Message)
	}
	noEvent(t, process.Events(), 150*time.Millisecond)

	// A malformed success payload reports a decode error instead of a
	// half-mapped goal.
	if err := process.Send(context.Background(), commandGoal("goal-bad", "s-test", protocol.GoalOpGet, nil, nil)); err != nil {
		t.Fatalf("send get: %v", err)
	}
	_ = waitFrameType(t, outbound, "goal")
	feedLine(t, input, `{"id":"goal-bad","type":"response","command":"goal","success":true,"data":{"goal":"nope"}}`)
	event = nextEvent(t, process.Events())
	failure, err = event.AsEventError()
	if err != nil {
		t.Fatalf("decode goal response error: %v", err)
	}
	if failure.Error.Code != protocol.ErrorCodeInternal {
		t.Fatalf("decode error code = %q", failure.Error.Code)
	}
}

func TestCapabilitiesAdvertiseGoals(t *testing.T) {
	if !New(Config{}).Capabilities().Goals {
		t.Fatal("OMP capabilities must advertise goals")
	}
}
