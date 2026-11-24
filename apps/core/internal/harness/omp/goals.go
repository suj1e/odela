package omp

import (
	"encoding/json"
	"fmt"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

const goalCommand = "goal"

// wireGoal is OMP's tracked goal. Timestamps are Unix milliseconds.
type wireGoal struct {
	Id              string  `json:"id"`
	Objective       string  `json:"objective"`
	Status          string  `json:"status"`
	TokenBudget     *int    `json:"tokenBudget"`
	TokensUsed      int     `json:"tokensUsed"`
	TimeUsedSeconds float64 `json:"timeUsedSeconds"`
	CreatedAt       int64   `json:"createdAt"`
	UpdatedAt       int64   `json:"updatedAt"`
}

// wireGoalState is OMP's goal mode snapshot. A state without a goal is
// meaningless, but the wire type allows it so malformed frames stay decodable.
type wireGoalState struct {
	Enabled bool      `json:"enabled"`
	Mode    string    `json:"mode"`
	Reason  *string   `json:"reason"`
	Goal    *wireGoal `json:"goal"`
}

// goalResult is the data payload of a successful `goal` response. Both fields
// are null when the session has no goal.
type goalResult struct {
	Goal  *wireGoal      `json:"goal"`
	State *wireGoalState `json:"state"`
}

type outGoal struct {
	Type        string  `json:"type"`
	Id          string  `json:"id"`
	Op          string  `json:"op"`
	Objective   *string `json:"objective,omitempty"`
	TokenBudget *int    `json:"token_budget,omitempty"`
}

// sendGoal drives OMP's `goal` RPC. Responses are correlated by command id so
// a rejection becomes a workspace error instead of an uncorrelated notice.
func (p *Process) sendGoal(cmd protocol.CommandGoal) error {
	if !cmd.Op.Valid() {
		return fmt.Errorf("omp: unsupported goal op %q", cmd.Op)
	}
	if cmd.Id != "" {
		p.mu.Lock()
		p.goalPending[cmd.Id] = string(cmd.Op)
		p.mu.Unlock()
	}
	if err := p.write(outGoal{
		Type:        goalCommand,
		Id:          cmd.Id,
		Op:          string(cmd.Op),
		Objective:   cmd.Objective,
		TokenBudget: cmd.TokenBudget,
	}); err != nil {
		p.forgetGoal(cmd.Id)
		return err
	}
	return nil
}

func (p *Process) forgetGoal(id string) {
	if id == "" {
		return
	}
	p.mu.Lock()
	delete(p.goalPending, id)
	p.mu.Unlock()
}

// finishGoalResponse resolves a `goal` response by its id. It reports whether
// the frame belonged to a tracked goal command so generic handling does not
// emit a second, uncorrelated error.
func (p *Process) finishGoalResponse(frame *wireFrame) bool {
	if frame.Id == "" {
		return false
	}
	p.mu.Lock()
	_, tracked := p.goalPending[frame.Id]
	if tracked {
		delete(p.goalPending, frame.Id)
	}
	p.mu.Unlock()
	if !tracked {
		return false
	}

	if !frame.Success {
		message := "OMP goal failed"
		if detail := responseErrorMessage(frame.Error); detail != "" {
			message += ": " + detail
		}
		p.emitError(protocol.ErrorCodeInternal, message, false)
		return true
	}
	if len(frame.Data) == 0 {
		return true
	}
	var result goalResult
	if err := json.Unmarshal(frame.Data, &result); err != nil {
		p.emitError(protocol.ErrorCodeInternal, "omp: decode goal response: "+err.Error(), false)
		return true
	}
	// A successful response is the authoritative outcome of the command and
	// is the only answer `get` receives; OMP also pushes goal_updated for
	// state changes, and clients apply both as latest-state snapshots.
	p.emitGoalUpdated(result.Goal, result.State)
	return true
}

// handleGoalUpdated maps OMP's goal_updated event. Either side may be null
// when the session has no goal left.
func (p *Process) handleGoalUpdated(frame *wireFrame) {
	p.emitGoalUpdated(frame.Goal, frame.State)
}

func (p *Process) emitGoalUpdated(goal *wireGoal, state *wireGoalState) {
	event := protocol.EventGoalUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Type:            protocol.EventTypeGoalUpdated,
	}
	if goal != nil {
		normalized := goal.toWorkspace()
		event.Goal = &normalized
	}
	if state != nil {
		normalized := state.toWorkspace()
		event.State = &normalized
	}
	p.emit(event)
}

// toWorkspace normalizes OMP's millisecond timestamps and status vocabulary
// into the workspace goal.
func (g wireGoal) toWorkspace() protocol.Goal {
	status := protocol.GoalStatus(g.Status)
	if !status.Valid() {
		status = protocol.GoalStatusActive
	}
	return protocol.Goal{
		Id:              g.Id,
		Objective:       g.Objective,
		Status:          status,
		TokenBudget:     g.TokenBudget,
		TokensUsed:      g.TokensUsed,
		TimeUsedSeconds: float32(g.TimeUsedSeconds),
		CreatedAt:       time.UnixMilli(g.CreatedAt).UTC(),
		UpdatedAt:       time.UnixMilli(g.UpdatedAt).UTC(),
	}
}

// toWorkspace normalizes OMP's goal mode snapshot. OMP's goal mode and reason
// vocabularies match the workspace; unknown values fall back to the only safe
// reading of a present goal.
func (s wireGoalState) toWorkspace() protocol.GoalState {
	mode := protocol.GoalStateMode(s.Mode)
	if !mode.Valid() {
		mode = protocol.GoalModeActive
	}
	state := protocol.GoalState{
		Enabled: s.Enabled,
		Mode:    mode,
	}
	if s.Reason != nil {
		reason := protocol.GoalStateReason(*s.Reason)
		if reason.Valid() {
			state.Reason = &reason
		}
	}
	if s.Goal != nil {
		state.Goal = s.Goal.toWorkspace()
	}
	return state
}
