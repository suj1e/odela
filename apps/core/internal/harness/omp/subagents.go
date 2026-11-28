package omp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

var _ harness.SubagentController = (*Process)(nil)

type subagentSnapshot struct {
	Id               string            `json:"id"`
	Index            int               `json:"index"`
	Agent            string            `json:"agent"`
	AgentSource      string            `json:"agentSource"`
	Description      string            `json:"description"`
	Status           string            `json:"status"`
	Task             string            `json:"task"`
	Assignment       string            `json:"assignment"`
	SessionFile      string            `json:"sessionFile"`
	LastUpdate       int64             `json:"lastUpdate"`
	ParentToolCallID string            `json:"parentToolCallId"`
	Progress         *subagentProgress `json:"progress"`
}

type subagentsResult struct {
	Subagents []protocol.Subagent
	Err       error
}

// Subagents returns OMP's current subagent registry snapshot. The live
// subagent lifecycle/progress frames remain the streaming source; this is the
// reconciliation read a client uses after a reconnect or a missed frame.
func (p *Process) Subagents(ctx context.Context) ([]protocol.Subagent, error) {
	id := "get-subagents-" + newRunID()
	wait := make(chan subagentsResult, 1)
	p.mu.Lock()
	if p.subagentsPending == nil {
		p.subagentsPending = make(map[string]chan subagentsResult)
	}
	p.subagentsPending[id] = wait
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.subagentsPending, id)
		p.mu.Unlock()
	}()
	if err := p.write(outGetSubagents{Type: "get_subagents", Id: id}); err != nil {
		return nil, err
	}
	select {
	case result := <-wait:
		return result.Subagents, result.Err
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func (p *Process) finishSubagents(frame *wireFrame) {
	p.mu.Lock()
	wait := p.subagentsPending[frame.Id]
	delete(p.subagentsPending, frame.Id)
	p.mu.Unlock()
	if wait == nil {
		return
	}
	if !frame.Success {
		wait <- subagentsResult{Err: subagentResponseError("get_subagents", frame)}
		return
	}
	var data struct {
		Subagents []subagentSnapshot `json:"subagents"`
	}
	if err := json.Unmarshal(frame.Data, &data); err != nil {
		wait <- subagentsResult{Err: err}
		return
	}
	subagents := make([]protocol.Subagent, 0, len(data.Subagents))
	for _, snapshot := range data.Subagents {
		if snapshot.Id == "" {
			continue
		}
		subagents = append(subagents, p.subagentFromSnapshot(snapshot))
	}
	wait <- subagentsResult{Subagents: subagents}
}

// ControlSubagent cancels or steers one running OMP subagent. OMP resolves the
// target through its own live registry; an unknown, finished or foreign id is
// reported in the response error.
func (p *Process) ControlSubagent(ctx context.Context, subagentID, op, message string) error {
	if subagentID == "" {
		return errors.New("omp: subagent id is required")
	}
	id := "subagent-control-" + newRunID()
	var out interface{}
	switch op {
	case "cancel":
		out = outCancelSubagent{Type: "cancel_subagent", Id: id, SubagentId: subagentID}
	case "steer":
		if strings.TrimSpace(message) == "" {
			return errors.New("omp: subagent message is required")
		}
		out = outSteerSubagent{
			Type: "steer_subagent", Id: id, SubagentId: subagentID, Message: message,
		}
	default:
		return fmt.Errorf("omp: unsupported subagent control %q", op)
	}

	wait := make(chan error, 1)
	p.mu.Lock()
	if p.subagentControlPending == nil {
		p.subagentControlPending = make(map[string]chan error)
	}
	p.subagentControlPending[id] = wait
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.subagentControlPending, id)
		p.mu.Unlock()
	}()
	if err := p.write(out); err != nil {
		return err
	}
	select {
	case err := <-wait:
		return err
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (p *Process) finishSubagentControl(frame *wireFrame) bool {
	if frame.Command != "cancel_subagent" && frame.Command != "steer_subagent" {
		return false
	}
	p.mu.Lock()
	wait := p.subagentControlPending[frame.Id]
	delete(p.subagentControlPending, frame.Id)
	p.mu.Unlock()
	if wait == nil {
		return true
	}
	if !frame.Success {
		wait <- subagentResponseError(frame.Command, frame)
		return true
	}
	// cancel_subagent reports cancelled:false for a target that is no longer
	// running. OMP defines that as idempotent, so it is not an error here.
	wait <- nil
	return true
}

func (p *Process) failPendingSubagentControl() {
	p.mu.Lock()
	pending := p.subagentControlPending
	p.subagentControlPending = make(map[string]chan error)
	p.mu.Unlock()
	for _, wait := range pending {
		select {
		case wait <- errors.New("omp: process ended before subagent control completed"):
		default:
		}
	}
}

func subagentResponseError(command string, frame *wireFrame) error {
	message := responseErrorMessage(frame.Error)
	if message == "" {
		return fmt.Errorf("omp: %s failed", command)
	}
	return fmt.Errorf("omp: %s failed: %s", command, message)
}

func (p *Process) subagentFromSnapshot(snapshot subagentSnapshot) protocol.Subagent {
	status := subagentStatus(snapshot.Status)
	updatedAt := time.Now().UTC()
	if snapshot.LastUpdate > 0 {
		updatedAt = time.UnixMilli(snapshot.LastUpdate).UTC()
	}
	subagent := protocol.Subagent{
		Id: snapshot.Id, Agent: snapshot.Agent, Status: status, UpdatedAt: updatedAt,
	}
	if snapshot.AgentSource != "" {
		subagent.AgentSource = &snapshot.AgentSource
	}
	if snapshot.Task != "" {
		subagent.Task = &snapshot.Task
	}
	if snapshot.Assignment != "" {
		subagent.Assignment = &snapshot.Assignment
	}
	if snapshot.Description != "" {
		subagent.Description = &snapshot.Description
	}
	if snapshot.Index > 0 {
		index := snapshot.Index
		subagent.Index = &index
	}
	if snapshot.SessionFile != "" {
		subagent.SessionFile = &snapshot.SessionFile
	}
	if snapshot.ParentToolCallID != "" {
		subagent.ParentToolCallId = &snapshot.ParentToolCallID
		parentToolID := p.toolID(snapshot.ParentToolCallID)
		subagent.ParentToolId = &parentToolID
	}
	if progress := snapshot.Progress; progress != nil {
		if progress.CurrentTool != "" {
			subagent.CurrentTool = &progress.CurrentTool
		}
		if progress.CurrentToolArgs != "" {
			subagent.CurrentToolArgs = &progress.CurrentToolArgs
		}
		if progress.CurrentToolIntent != "" {
			subagent.CurrentToolIntent = &progress.CurrentToolIntent
		}
		if progress.Tokens > 0 {
			subagent.Tokens = &progress.Tokens
		}
		if progress.ContextTokens > 0 {
			subagent.ContextTokens = &progress.ContextTokens
		}
		if progress.ContextWindow > 0 {
			subagent.ContextWindow = &progress.ContextWindow
		}
	}
	return subagent
}

type subagentPayload struct {
	ID               string          `json:"id"`
	Index            int             `json:"index"`
	Agent            string          `json:"agent"`
	AgentSource      string          `json:"agentSource"`
	Status           string          `json:"status"`
	Task             string          `json:"task"`
	Assignment       string          `json:"assignment"`
	Description      string          `json:"description"`
	SessionFile      string          `json:"sessionFile"`
	ParentToolCallID string          `json:"parentToolCallId"`
	Detached         bool            `json:"detached"`
	Progress         json.RawMessage `json:"progress"`
}

type subagentProgress struct {
	ID                string `json:"id"`
	Status            string `json:"status"`
	CurrentTool       string `json:"currentTool"`
	CurrentToolArgs   string `json:"currentToolArgs"`
	CurrentToolIntent string `json:"currentToolIntent"`
	Tokens            int    `json:"tokens"`
	ContextTokens     int    `json:"contextTokens"`
	ContextWindow     int    `json:"contextWindow"`
}

func (p *Process) handleSubagentFrame(frame *wireFrame) {
	var payload subagentPayload
	if len(frame.Payload) == 0 || json.Unmarshal(frame.Payload, &payload) != nil {
		return
	}
	if frame.Type == "subagent_progress" {
		var progress subagentProgress
		if len(payload.Progress) > 0 {
			_ = json.Unmarshal(payload.Progress, &progress)
		}
		if payload.ID == "" {
			payload.ID = progress.ID
		}
		if payload.Status == "" {
			payload.Status = progress.Status
		}
		if payload.Task == "" {
			payload.Task = progress.CurrentToolIntent
		}
		payload.Progress = nil
		p.emitSubagent(payload, progress)
		return
	}
	if frame.Type == "subagent_event" {
		// Full event frames are already represented by lifecycle/progress;
		// do not turn every child token into a workspace frame.
		return
	}
	p.emitSubagent(payload, subagentProgress{})
}

func subagentStatus(raw string) protocol.SubagentStatus {
	switch raw {
	case "completed":
		return protocol.SubagentStatusCompleted
	case "failed":
		return protocol.SubagentStatusFailed
	case "aborted":
		return protocol.SubagentStatusAborted
	case "pending":
		return protocol.SubagentStatusPending
	default:
		// started/running and unknown future statuses are active until a
		// terminal lifecycle frame arrives.
		return protocol.SubagentStatusRunning
	}
}

func (p *Process) emitSubagent(payload subagentPayload, progress subagentProgress) {
	if payload.ID == "" {
		return
	}
	status := subagentStatus(payload.Status)
	subagent := protocol.Subagent{
		Id: payload.ID, Agent: payload.Agent, Status: status, UpdatedAt: time.Now().UTC(),
	}
	if payload.AgentSource != "" {
		subagent.AgentSource = &payload.AgentSource
	}
	if payload.Task != "" {
		subagent.Task = &payload.Task
	}
	if payload.Assignment != "" {
		subagent.Assignment = &payload.Assignment
	}
	if payload.Description != "" {
		subagent.Description = &payload.Description
	}
	if payload.Index > 0 {
		index := payload.Index
		subagent.Index = &index
	}
	if payload.SessionFile != "" {
		subagent.SessionFile = &payload.SessionFile
	}
	if payload.ParentToolCallID != "" {
		subagent.ParentToolCallId = &payload.ParentToolCallID
		parentToolID := p.toolID(payload.ParentToolCallID)
		subagent.ParentToolId = &parentToolID
	}
	if payload.Detached {
		detached := true
		subagent.Detached = &detached
	}
	if progress.CurrentTool != "" {
		subagent.CurrentTool = &progress.CurrentTool
	}
	if progress.CurrentToolArgs != "" {
		subagent.CurrentToolArgs = &progress.CurrentToolArgs
	}
	if progress.CurrentToolIntent != "" {
		subagent.CurrentToolIntent = &progress.CurrentToolIntent
	}
	if progress.Tokens > 0 {
		subagent.Tokens = &progress.Tokens
	}
	if progress.ContextTokens > 0 {
		subagent.ContextTokens = &progress.ContextTokens
	}
	if progress.ContextWindow > 0 {
		subagent.ContextWindow = &progress.ContextWindow
	}
	p.emit(protocol.EventSubagentUpdated{
		ProtocolVersion: protocol.V1, SessionId: p.sessionID,
		Subagent: subagent, Type: protocol.EventTypeSubagentUpdated,
	})
}
