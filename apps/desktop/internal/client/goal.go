package client

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// GoalResult is core's answer to a goal command. Core returns the current
// goal and its session state; some adapters answer with only one of them, so
// both are exposed and either may be empty.
type GoalResult struct {
	Goal  protocol.Goal
	State protocol.GoalState
}

// Goal reads or changes the session goal. An empty result means core accepted
// the command and will publish goal.updated.
func (c *SocketClient) Goal(ctx context.Context, op protocol.CommandGoalOp, objective string) (GoalResult, error) {
	if !op.Valid() {
		return GoalResult{}, fmt.Errorf("client: goal: unknown op %q", op)
	}
	objective = strings.TrimSpace(objective)
	if op == protocol.GoalOpCreate && objective == "" {
		return GoalResult{}, errors.New("client: goal create needs an objective")
	}
	id := fmt.Sprintf("goal-%d", c.nextID.Add(1))
	cmd, err := goalCommand(id, c.sessionID, op, objective)
	if err != nil {
		return GoalResult{}, err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return GoalResult{}, err
	}
	if !response.Ok {
		return GoalResult{}, goalError(string(op), response)
	}
	return goalResultFromResult(response.Result)
}

func goalError(operation string, response protocol.Response) error {
	if response.Error != nil && response.Error.Message != "" {
		return fmt.Errorf("client: goal %s: %s", operation, response.Error.Message)
	}
	return fmt.Errorf("client: goal %s failed", operation)
}

func goalCommand(id, sessionID string, op protocol.CommandGoalOp, objective string) (protocol.Command, error) {
	value := protocol.CommandGoal{
		Id:              id,
		Op:              op,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeGoal,
	}
	if objective != "" {
		value.Objective = &objective
	}
	var cmd protocol.Command
	err := cmd.FromCommandGoal(value)
	return cmd, err
}

// goalResultFromResult decodes the {goal,state} result. Either key may be
// absent; a state alone is authoritative, and a goal alone is filled into
// the state so callers see one consistent shape.
func goalResultFromResult(result *map[string]interface{}) (GoalResult, error) {
	if result == nil {
		return GoalResult{}, nil
	}
	raw := *result
	var out GoalResult
	hasGoal, hasState := false, false
	if value, ok := raw["goal"]; ok && value != nil {
		goal, err := decodeGoal(value)
		if err != nil {
			return GoalResult{}, err
		}
		out.Goal = goal
		hasGoal = true
	}
	if value, ok := raw["state"]; ok && value != nil {
		state, err := decodeGoalState(value)
		if err != nil {
			return GoalResult{}, err
		}
		out.State = state
		hasState = true
	}
	if !hasGoal && hasState && out.State.Goal.Id != "" {
		out.Goal = out.State.Goal
	}
	if hasGoal && out.State.Goal.Id == "" {
		out.State.Goal = out.Goal
	}
	return out, nil
}

func decodeGoal(value interface{}) (protocol.Goal, error) {
	data, err := json.Marshal(value)
	if err != nil {
		return protocol.Goal{}, fmt.Errorf("client: decode goal: %w", err)
	}
	var goal protocol.Goal
	if err := json.Unmarshal(data, &goal); err != nil {
		return protocol.Goal{}, fmt.Errorf("client: decode goal: %w", err)
	}
	return goal, nil
}

func decodeGoalState(value interface{}) (protocol.GoalState, error) {
	data, err := json.Marshal(value)
	if err != nil {
		return protocol.GoalState{}, fmt.Errorf("client: decode goal state: %w", err)
	}
	var state protocol.GoalState
	if err := json.Unmarshal(data, &state); err != nil {
		return protocol.GoalState{}, fmt.Errorf("client: decode goal state: %w", err)
	}
	return state, nil
}
