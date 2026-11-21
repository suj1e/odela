package pi

import (
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func (p *Process) handleToolStart(frame *wireFrame) {
	p.mu.Lock()
	defer p.mu.Unlock()
	tool := p.toolFromFrame(frame, protocol.ToolStatusRunning)
	tool.StartedAt = p.now().UTC()
	p.ensureTurnLocked()
	turnID := p.turnID
	tool.TurnId = &turnID
	p.toolIDs[frame.ToolCallId] = tool
	p.emit(protocol.EventToolStarted{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Tool:            tool,
		Type:            protocol.EventTypeToolStarted,
	})
}

func (p *Process) handleToolUpdate(frame *wireFrame) {
	p.mu.Lock()
	defer p.mu.Unlock()
	tool, ok := p.toolIDs[frame.ToolCallId]
	if !ok {
		tool = p.toolFromFrame(frame, protocol.ToolStatusRunning)
		tool.StartedAt = p.now().UTC()
	}
	tool.Status = protocol.ToolStatusRunning
	if partial := decodeObject(frame.PartialResult); partial != nil {
		tool.PartialResult = partial
	}
	p.toolIDs[frame.ToolCallId] = tool
	p.emit(protocol.EventToolUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Tool:            tool,
		Type:            protocol.EventTypeToolUpdated,
	})
}

func (p *Process) handleToolEnd(frame *wireFrame) {
	p.mu.Lock()
	defer p.mu.Unlock()
	tool, ok := p.toolIDs[frame.ToolCallId]
	if !ok {
		tool = p.toolFromFrame(frame, protocol.ToolStatusRunning)
		tool.StartedAt = p.now().UTC()
	}
	delete(p.toolIDs, frame.ToolCallId)
	tool.Status = protocol.ToolStatusCompleted
	switch {
	case p.aborting || p.lastStop == "aborted":
		tool.Status = protocol.ToolStatusCancelled
	case frame.IsError:
		tool.Status = protocol.ToolStatusFailed
		tool.Error = p.workspaceError(protocol.ErrorCodeInternal, "tool call failed", false)
	}
	if result := decodeObject(frame.Result); result != nil {
		tool.Result = result
	}
	completed := p.now().UTC()
	tool.CompletedAt = &completed
	p.emit(protocol.EventToolCompleted{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Tool:            tool,
		Type:            protocol.EventTypeToolCompleted,
	})
}

func (p *Process) toolFromFrame(frame *wireFrame, status protocol.ToolStatus) protocol.Tool {
	tool := protocol.Tool{
		Id:        frame.ToolCallId,
		SessionId: p.sessionID,
		Name:      frame.ToolName,
		Status:    status,
	}
	if tool.Id == "" {
		tool.Id = fmt.Sprintf("tool-%s-%d", p.runID, len(p.toolIDs)+1)
	}
	tool.Input = decodeObject(frame.Args)
	return tool
}
