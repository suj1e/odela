package omp

import (
	"encoding/json"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func (p *Process) handleToolStart(frame *wireFrame) {
	tool := p.buildTool(frame, protocol.ToolStatusRunning)
	p.storeTool(tool)
	p.emit(protocol.EventToolStarted{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Tool:            tool,
		Type:            protocol.EventTypeToolStarted,
	})
}

func (p *Process) handleToolUpdate(frame *wireFrame) {
	tool, created := p.ensureTool(frame)
	tool.PartialResult = decodeObject(frame.PartialResult)
	if input := decodeObject(frame.Args); input != nil {
		tool.Input = input
	}
	p.storeTool(tool)
	if created {
		p.emit(protocol.EventToolStarted{
			ProtocolVersion: protocol.V1,
			SessionId:       p.sessionID,
			Tool:            tool,
			Type:            protocol.EventTypeToolStarted,
		})
	}
	p.emit(protocol.EventToolUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Tool:            tool,
		Type:            protocol.EventTypeToolUpdated,
	})
}

func (p *Process) handleToolEnd(frame *wireFrame) {
	tool, created := p.ensureTool(frame)
	if created {
		p.emit(protocol.EventToolStarted{
			ProtocolVersion: protocol.V1,
			SessionId:       p.sessionID,
			Tool:            tool,
			Type:            protocol.EventTypeToolStarted,
		})
	}
	tool.Result = decodeObject(frame.Result)
	tool.PartialResult = nil
	completedAt := time.Now().UTC()
	tool.CompletedAt = &completedAt

	p.mu.Lock()
	aborting := p.aborting
	p.mu.Unlock()
	switch {
	case aborting:
		// OMP reports an aborted tool as isError with "Aborted: Cancelled";
		// the abort state is the only reliable cancelled signal.
		tool.Status = protocol.ToolStatusCancelled
	case frame.IsError:
		tool.Status = protocol.ToolStatusFailed
		tool.Error = &protocol.Error{
			Code:      protocol.ErrorCodeInternal,
			Message:   "tool reported an error",
			Retryable: false,
		}
	default:
		tool.Status = protocol.ToolStatusCompleted
	}
	p.storeTool(tool)
	p.emit(protocol.EventToolCompleted{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Tool:            tool,
		Type:            protocol.EventTypeToolCompleted,
	})
}

func (p *Process) buildTool(frame *wireFrame, status protocol.ToolStatus) protocol.Tool {
	p.mu.Lock()
	turnID := p.turnID
	p.mu.Unlock()
	tool := protocol.Tool{
		Id:        p.toolID(frame.ToolCallId),
		SessionId: p.sessionID,
		Name:      frame.ToolName,
		Status:    status,
		StartedAt: time.Now().UTC(),
		Input:     decodeObject(frame.Args),
	}
	if turnID != "" {
		tool.TurnId = &turnID
	}
	return tool
}

// ensureTool returns the stored tool card, creating one when a start frame was
// lost or the harness began with an update.
func (p *Process) ensureTool(frame *wireFrame) (protocol.Tool, bool) {
	id := p.toolID(frame.ToolCallId)
	p.mu.Lock()
	tool, ok := p.tools[id]
	p.mu.Unlock()
	if ok {
		return tool, false
	}
	return p.buildTool(frame, protocol.ToolStatusRunning), true
}

func (p *Process) storeTool(tool protocol.Tool) {
	p.mu.Lock()
	p.tools[tool.Id] = tool
	p.mu.Unlock()
}

func decodeObject(raw json.RawMessage) *map[string]interface{} {
	if len(raw) == 0 || string(raw) == "null" {
		return nil
	}
	var object map[string]interface{}
	if err := json.Unmarshal(raw, &object); err != nil {
		return nil
	}
	return &object
}
