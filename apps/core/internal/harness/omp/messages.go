package omp

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/suj1e/odela/apps/core/internal/media"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// messageID keeps a stable workspace id for an OMP process-local messageId.
// The id survives only within this process run; completed messages are stored
// by core, so ids never need to be regenerated for history.
func (p *Process) messageID(ompID string) string {
	p.mu.Lock()
	defer p.mu.Unlock()
	key := ompID
	if key == "" {
		key = "last"
	}
	if id, ok := p.messageIDs[key]; ok {
		return id
	}
	id := fmt.Sprintf("msg-%s-%d", p.runID, len(p.messageIDs)+1)
	p.messageIDs[key] = id
	return id
}

// toolID gives each OMP tool call a workspace id and keeps it stable across
// start/update/end.
func (p *Process) toolID(callID string) string {
	p.mu.Lock()
	defer p.mu.Unlock()
	key := callID
	if key == "" {
		key = "last"
	}
	if id, ok := p.toolIDs[key]; ok {
		return id
	}
	id := fmt.Sprintf("tool-%s-%d", p.runID, len(p.toolIDs)+1)
	p.toolIDs[key] = id
	return id
}

func (p *Process) handleMessageUpdate(frame *wireFrame) {
	var event omAssistantEvent
	if err := json.Unmarshal(frame.AssistantMessageEvent, &event); err != nil {
		return
	}
	var part protocol.EventMessageDeltaPart
	switch event.Type {
	case "thinking_delta":
		part = protocol.MessageDeltaPartThinking
	case "text_delta":
		part = protocol.MessageDeltaPartText
	default:
		return
	}
	if event.Delta == "" {
		return
	}
	p.mu.Lock()
	turnID := p.turnID
	p.mu.Unlock()
	if turnID == "" {
		return
	}
	p.emit(protocol.EventMessageDelta{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		TurnId:          turnID,
		MessageId:       p.messageID(frame.MessageId),
		Part:            part,
		Delta:           event.Delta,
		Type:            protocol.EventTypeMessageDelta,
	})
}

func (p *Process) handleMessageEnd(frame *wireFrame) {
	var message omMessage
	if err := json.Unmarshal(frame.Message, &message); err != nil {
		return
	}
	p.mu.Lock()
	turnID := p.turnID
	p.mu.Unlock()
	converted := p.messageFromOMP(frame.MessageId, message, turnID)
	if converted == nil {
		return
	}
	p.emit(protocol.EventMessageCompleted{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Message:         *converted,
		Type:            protocol.EventTypeMessageCompleted,
	})
}

func (p *Process) messageFromOMP(ompID string, message omMessage, turnID string) *protocol.Message {
	id := p.messageID(ompID)
	parts := make([]protocol.MessagePart, 0, len(message.Content))
	for index, content := range message.Content {
		part := protocol.MessagePart{Id: fmt.Sprintf("%s-p%d", id, index)}
		switch content.Type {
		case "text":
			text := content.Text
			part.Type = protocol.MessagePartTypeText
			part.Text = &text
		case "thinking":
			text := content.Thinking
			part.Type = protocol.MessagePartTypeThinking
			part.Text = &text
			if content.Narration {
				narration := true
				part.Narration = &narration
			}
		case "image":
			if image := ompImage(content); image != nil {
				part.Type = protocol.MessagePartTypeImage
				part.Image = image
			} else {
				continue
			}
		case "toolCall":
			toolID := p.toolID(content.Id)
			part.Type = protocol.MessagePartTypeTool
			part.ToolCallId = &toolID
			if content.Name != "" {
				name := content.Name
				part.ToolName = &name
			}
			if len(content.Arguments) > 0 {
				args := string(content.Arguments)
				part.ToolArgs = &args
			}
		default:
			continue
		}
		parts = append(parts, part)
	}
	if len(parts) == 0 {
		return nil
	}
	createdAt := time.Now().UTC()
	if message.Timestamp > 0 {
		createdAt = time.UnixMilli(message.Timestamp).UTC()
	}
	converted := &protocol.Message{
		Id:        id,
		SessionId: p.sessionID,
		Role:      messageRole(message.Role),
		Parts:     parts,
		CreatedAt: createdAt,
		Usage:     usageFromOMP(message.Usage),
	}
	if turnID != "" {
		converted.TurnId = &turnID
	}
	return converted
}

func messageRole(role string) protocol.MessageRole {
	switch role {
	case "assistant":
		return protocol.MessageRoleAssistant
	case "user":
		return protocol.MessageRoleUser
	case "toolResult", "tool":
		return protocol.MessageRoleTool
	default:
		return protocol.MessageRoleSystem
	}
}

func usageFromOMP(usage *omUsage) *protocol.Usage {
	if usage == nil {
		return nil
	}
	converted := &protocol.Usage{
		InputTokens:      new(usage.Input),
		OutputTokens:     new(usage.Output),
		CacheReadTokens:  new(usage.CacheRead),
		CacheWriteTokens: new(usage.CacheWrite),
		TotalTokens:      new(usage.TotalTokens),
		ReasoningTokens:  new(usage.ReasoningTokens),
	}
	if usage.Cost != nil {
		cost := float32(usage.Cost.Total)
		converted.Cost = &cost
	}
	return converted
}

// ompImage normalizes the documented image block shape. Persisted sessions
// externalize images to ~/.omp/agent/blobs, so resolve those refs before the
// workspace boundary; live RPC frames normally carry base64 directly.
func ompImage(content omContent) *protocol.InlineImage {
	data := content.Data
	if hash, ok := strings.CutPrefix(data, "blob:sha256:"); ok && isSHA256(hash) {
		home, err := os.UserHomeDir()
		if err != nil {
			return nil
		}
		raw, err := os.ReadFile(filepath.Join(home, ".omp", "agent", "blobs", hash))
		if err != nil || len(raw) > (9<<20) {
			return nil
		}
		data = base64.StdEncoding.EncodeToString(raw)
	}
	return media.Inline(data, content.MimeType, "")
}

func isSHA256(value string) bool {
	if len(value) != 64 {
		return false
	}
	for _, char := range value {
		if (char < '0' || char > '9') && (char < 'a' || char > 'f') {
			return false
		}
	}
	return true
}
