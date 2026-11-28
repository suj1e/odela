package omp

import (
	"encoding/json"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// modelRef normalizes OMP's split provider/id pair into the workspace's single
// model string. Provider names never contain a slash; model ids may.
func modelRef(provider, id string) string {
	if id == "" {
		return ""
	}
	if provider == "" || strings.HasPrefix(id, provider+"/") {
		return id
	}
	return provider + "/" + id
}

func (d getStateData) toWorkspace() *protocol.SessionState {
	state := &protocol.SessionState{}
	if d.Model != nil {
		if model := modelRef(d.Model.Provider, d.Model.Id); model != "" {
			state.Model = &model
		}
	}
	if d.ThinkingLevel != "" {
		level := d.ThinkingLevel
		state.ThinkingLevel = &level
	}
	if d.QueuedMessages != nil {
		queued := d.QueuedMessages
		state.QueuedMessages = &queued
	}
	if d.TodoPhases != nil {
		phases := todoPhaseNames(d.TodoPhases)
		state.TodoPhases = &phases
	}
	state.IsCompacting = new(d.IsCompacting)
	state.AutoCompactionEnabled = new(d.AutoCompactionEnabled)
	state.FastModeEnabled = new(d.FastModeEnabled)
	state.FastModeActive = new(d.FastModeActive)
	state.SlowModeSupported = new(d.SlowModeSupported)
	state.SlowModeEnabled = new(d.SlowModeEnabled)
	if d.SlowModeScope != "" {
		state.SlowModeScope = &d.SlowModeScope
	}
	if d.SteeringMode != "" {
		mode := d.SteeringMode
		state.SteeringMode = &mode
	}
	if d.FollowUpMode != "" {
		mode := d.FollowUpMode
		state.FollowUpMode = &mode
	}
	if d.InterruptMode != "" {
		mode := d.InterruptMode
		state.InterruptMode = &mode
	}
	if d.ContextUsage != nil {
		state.ContextUsage = &struct {
			ContextWindow int     `json:"contextWindow"`
			Percent       float32 `json:"percent"`
			Tokens        int     `json:"tokens"`
		}{
			ContextWindow: d.ContextUsage.ContextWindow,
			Percent:       d.ContextUsage.Percent,
			Tokens:        d.ContextUsage.Tokens,
		}
	}
	return state
}

// refreshState requests a fresh get_state snapshot after a terminal turn or
// compaction. The handshake snapshot goes stale as context, queues and native
// files change during a run.
func (p *Process) refreshState() {
	if p.closed.Load() {
		return
	}
	_ = p.write(outGetState{Type: "get_state", Id: "state-" + newRunID()})
}

// finishGetStateResponse applies one get_state snapshot. When model_changed
// asked for the refresh, the model or thinking difference becomes
// session.updated because the frame itself carries no payload; routine
// refreshes stay silent.
func (p *Process) finishGetStateResponse(frame *wireFrame) {
	if frame.Command != "get_state" || len(frame.Data) == 0 {
		return
	}
	var data getStateData
	if err := json.Unmarshal(frame.Data, &data); err != nil {
		return
	}

	p.mu.Lock()
	previousModel, previousThinking := "", ""
	if p.state != nil {
		if p.state.Model != nil {
			previousModel = *p.state.Model
		}
		if p.state.ThinkingLevel != nil {
			previousThinking = *p.state.ThinkingLevel
		}
	}
	p.state = data.toWorkspace()
	if data.Model != nil && data.Model.Provider != "" {
		p.modelProvider = data.Model.Provider
	}
	if data.SessionFile != "" {
		p.nativeFile = data.SessionFile
	}
	if data.ConfiguredThinkingLevel != "" {
		p.configuredThinking = data.ConfiguredThinkingLevel
	}
	model, thinking := p.takeModelDiffLocked(previousModel, previousThinking)
	p.mu.Unlock()

	if model == nil && thinking == nil {
		return
	}
	p.emit(protocol.EventSessionUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Model:           model,
		ThinkingLevel:   thinking,
		Type:            protocol.EventTypeSessionUpdated,
	})
}

func (p *Process) takeModelDiffLocked(previousModel, previousThinking string) (*string, *string) {
	if !p.modelRefreshPending {
		return nil, nil
	}
	p.modelRefreshPending = false
	var model, thinking *string
	if p.state != nil {
		if p.state.Model != nil && *p.state.Model != previousModel {
			model = p.state.Model
		}
		if p.state.ThinkingLevel != nil && *p.state.ThinkingLevel != previousThinking {
			thinking = p.state.ThinkingLevel
		}
	}
	return model, thinking
}

// todoPhaseNames keeps the workspace's flat phase names from OMP's phase
// objects, accepting a bare string for older frames.
func todoPhaseNames(raw []json.RawMessage) []string {
	phases := make([]string, 0, len(raw))
	for _, item := range raw {
		var name string
		if json.Unmarshal(item, &name) == nil {
			phases = append(phases, name)
			continue
		}
		var phase struct {
			Name string `json:"name"`
		}
		if json.Unmarshal(item, &phase) == nil && phase.Name != "" {
			phases = append(phases, phase.Name)
		}
	}
	return phases
}
