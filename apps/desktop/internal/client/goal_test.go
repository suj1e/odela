package client

import (
	"testing"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func TestGoalCommandShape(t *testing.T) {
	cmd, err := goalCommand("goal-1", "ses_1", protocol.GoalOpCreate, "Ship P1 parity")
	if err != nil {
		t.Fatalf("command: %v", err)
	}
	create, err := cmd.AsCommandGoal()
	if err != nil {
		t.Fatalf("not a goal command: %v", err)
	}
	if create.Op != protocol.GoalOpCreate || create.Objective == nil ||
		*create.Objective != "Ship P1 parity" || create.SessionId != "ses_1" {
		t.Fatalf("goal command = %+v", create)
	}
	if create.TokenBudget != nil {
		t.Fatalf("token budget = %v, want unset", *create.TokenBudget)
	}

	pause, err := goalCommand("goal-2", "ses_1", protocol.GoalOpPause, "")
	if err != nil {
		t.Fatalf("pause command: %v", err)
	}
	value, err := pause.AsCommandGoal()
	if err != nil {
		t.Fatalf("not a goal command: %v", err)
	}
	if value.Op != protocol.GoalOpPause || value.Objective != nil {
		t.Fatalf("pause = %+v", value)
	}
}

func TestGoalResultParsesStateAndGoal(t *testing.T) {
	raw := map[string]interface{}{
		"goal": map[string]interface{}{
			"id": "goal-1", "objective": "Ship P1 parity", "status": "active",
			"tokensUsed": 12, "timeUsedSeconds": 3,
		},
		"state": map[string]interface{}{
			"enabled": true,
			"mode":    "active",
			"goal": map[string]interface{}{
				"id": "goal-1", "objective": "Ship P1 parity", "status": "active",
				"tokensUsed": 12, "timeUsedSeconds": 3,
			},
		},
	}
	result, err := goalResultFromResult(&raw)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	if result.Goal.Id != "goal-1" || result.Goal.Objective != "Ship P1 parity" ||
		result.Goal.Status != protocol.GoalStatusActive || result.Goal.TokensUsed != 12 {
		t.Fatalf("goal = %+v", result.Goal)
	}
	if !result.State.Enabled || result.State.Goal.Id != "goal-1" {
		t.Fatalf("state = %+v", result.State)
	}
}

func TestGoalResultFillsMissingHalf(t *testing.T) {
	stateOnly := map[string]interface{}{
		"state": map[string]interface{}{
			"enabled": true,
			"mode":    "active",
			"goal": map[string]interface{}{
				"id": "goal-2", "objective": "Finish", "status": "paused",
			},
		},
	}
	result, err := goalResultFromResult(&stateOnly)
	if err != nil {
		t.Fatalf("state parse: %v", err)
	}
	if result.Goal.Id != "goal-2" {
		t.Fatalf("goal = %+v, want state goal", result.Goal)
	}

	goalOnly := map[string]interface{}{
		"goal": map[string]interface{}{
			"id": "goal-3", "objective": "Ship", "status": "complete",
		},
	}
	result, err = goalResultFromResult(&goalOnly)
	if err != nil {
		t.Fatalf("goal parse: %v", err)
	}
	if result.State.Goal.Id != "goal-3" {
		t.Fatalf("state = %+v, want goal filled in", result.State)
	}

	if empty, err := goalResultFromResult(nil); err != nil || empty.Goal.Id != "" {
		t.Fatalf("nil result = %+v, %v", empty, err)
	}
}
