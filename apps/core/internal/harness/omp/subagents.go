package omp

import (
	"encoding/json"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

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

func (p *Process) emitSubagent(payload subagentPayload, progress subagentProgress) {
	if payload.ID == "" {
		return
	}
	status := protocol.SubagentStatusRunning
	switch payload.Status {
	case "started", "pending", "running":
		status = protocol.SubagentStatusRunning
	case "completed":
		status = protocol.SubagentStatusCompleted
	case "failed":
		status = protocol.SubagentStatusFailed
	case "aborted":
		status = protocol.SubagentStatusAborted
	}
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
