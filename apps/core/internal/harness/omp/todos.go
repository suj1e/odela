package omp

import (
	"context"
	"encoding/json"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

type TodoPhase = protocol.TodoPhase
type TodoItem = protocol.TodoTask

var _ harness.TodoSetter = (*Process)(nil)

// SetTodos writes OMP's todo phases.
func (p *Process) SetTodos(ctx context.Context, phases []protocol.TodoPhase) error {
	normalized := make([]TodoPhase, len(phases))
	for index, phase := range phases {
		tasks := make([]TodoItem, len(phase.Tasks))
		copy(tasks, phase.Tasks)
		normalized[index] = TodoPhase{Name: phase.Name, Tasks: tasks}
	}
	return p.write(outSetTodos{
		Type:   "set_todos",
		Id:     "todos-" + newRunID(),
		Phases: normalized,
	})
}

// finishSetTodosResponse mirrors OMP's normalized phases into workspace state.
// A failed response is left to the shared error path so the user sees why the
// write was rejected.
func (p *Process) finishSetTodosResponse(frame *wireFrame) bool {
	if frame.Command != "set_todos" || !frame.Success || len(frame.Data) == 0 {
		return false
	}
	var data struct {
		TodoPhases []json.RawMessage `json:"todoPhases"`
	}
	if err := json.Unmarshal(frame.Data, &data); err != nil {
		return true
	}
	phases := todoPhaseNames(data.TodoPhases)
	p.mu.Lock()
	if p.state == nil {
		p.state = &protocol.SessionState{}
	}
	p.state.TodoPhases = &phases
	p.mu.Unlock()
	return true
}
