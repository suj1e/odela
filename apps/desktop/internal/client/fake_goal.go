package client

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Goal emulates goal mode: one goal per fake session, with goal.updated after
// every change so the UI's event path is exercised too.
func (f *FakeClient) Goal(_ context.Context, op protocol.CommandGoalOp, objective string) (GoalResult, error) {
	objective = strings.TrimSpace(objective)
	f.mu.Lock()
	var result GoalResult
	var emitted *protocol.Goal
	switch op {
	case protocol.GoalOpGet:
		result = f.goalResultLocked()
		f.mu.Unlock()
		return result, nil
	case protocol.GoalOpCreate:
		if objective == "" {
			f.mu.Unlock()
			return GoalResult{}, fmt.Errorf("client: goal create needs an objective")
		}
		now := time.Now().UTC()
		f.goal = &protocol.Goal{
			Id:        fmt.Sprintf("goal-%d", nextID()),
			Objective: objective,
			Status:    protocol.GoalStatusActive,
			CreatedAt: now,
			UpdatedAt: now,
		}
	case protocol.GoalOpPause, protocol.GoalOpResume, protocol.GoalOpDrop:
		if f.goal == nil {
			f.mu.Unlock()
			return GoalResult{}, fmt.Errorf("client: goal %s: no goal", op)
		}
		goal := *f.goal
		goal.UpdatedAt = time.Now().UTC()
		switch op {
		case protocol.GoalOpPause:
			goal.Status = protocol.GoalStatusPaused
		case protocol.GoalOpResume:
			goal.Status = protocol.GoalStatusActive
		case protocol.GoalOpDrop:
			goal.Status = protocol.GoalStatusDropped
		}
		emitted = &goal
		if op == protocol.GoalOpDrop {
			f.goal = nil
		} else {
			f.goal = &goal
		}
	default:
		f.mu.Unlock()
		return GoalResult{}, fmt.Errorf("client: goal: unknown op %q", op)
	}
	if f.goal != nil {
		goal := *f.goal
		emitted = &goal
		result.Goal = goal
		result.State = fakeGoalState(&goal)
	} else if emitted != nil {
		result.Goal = *emitted
		result.State = fakeGoalState(emitted)
	}
	f.mu.Unlock()

	state := result.State
	f.emitGoal(emitted, &state)
	return result, nil
}

func (f *FakeClient) goalResultLocked() GoalResult {
	var result GoalResult
	if f.goal == nil {
		return result
	}
	goal := *f.goal
	result.Goal = goal
	result.State = fakeGoalState(&goal)
	return result
}

func fakeGoalState(goal *protocol.Goal) protocol.GoalState {
	if goal == nil {
		return protocol.GoalState{}
	}
	state := protocol.GoalState{
		Enabled: goal.Status == protocol.GoalStatusActive,
		Goal:    *goal,
		Mode:    protocol.GoalModeActive,
	}
	if goal.Status == protocol.GoalStatusComplete {
		state.Mode = protocol.GoalModeExiting
		reason := protocol.GoalModeReasonCompleted
		state.Reason = &reason
	}
	return state
}

func (f *FakeClient) emitGoal(goal *protocol.Goal, state *protocol.GoalState) {
	f.push(func(e *protocol.Event) error {
		return e.FromEventGoalUpdated(protocol.EventGoalUpdated{
			Goal:            goal,
			ProtocolVersion: protocol.V1,
			Seq:             f.nextSeq(),
			SessionId:       FakeSessionID,
			State:           state,
			Type:            protocol.EventTypeGoalUpdated,
		})
	})
}
