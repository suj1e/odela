package pi

import (
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/media"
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
	if partial := normalizeToolPayload(frame.PartialResult); partial != nil {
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
	var failureText string
	if frame.IsError {
		// Extract the real failure text before the size bound replaces an
		// oversized payload with a truncation note.
		failureText = toolErrorText(decodeObject(frame.Result), frame)
	}
	result := normalizeToolPayload(frame.Result)
	tool.Status = protocol.ToolStatusCompleted
	switch {
	case p.aborting || p.lastStop == "aborted":
		tool.Status = protocol.ToolStatusCancelled
	case frame.IsError:
		tool.Status = protocol.ToolStatusFailed
		tool.Error = p.workspaceError(protocol.ErrorCodeInternal, failureText, false)
	}
	if result != nil {
		if images := media.ImagesFromContent((*result)["content"]); len(images) > 0 {
			tool.Images = &images
		}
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
	// Pi's subagent extension reports finished children inline on the tool
	// result. This is observation only: no wait/close/fork controls and no
	// child transcript handle.
	if frame.ToolName == "subagent" && len(frame.Result) > 0 {
		p.observeSyncSubagents(frame.ToolCallId, tool.Id, frame.Result)
	}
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
