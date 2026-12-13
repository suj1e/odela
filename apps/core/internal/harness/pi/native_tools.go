package pi

import (
	"encoding/json"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// nativeToolHistory rebuilds the tool cards that the live RPC path normally
// receives from tool_execution_* events. The native JSONL is the only source
// after a core restart, so arguments, result text, images and status all come
// from the persisted messages.
type nativeToolHistory struct {
	sessionID string
	order     []string
	tools     map[string]*protocol.Tool
}

func newNativeToolHistory(sessionID string) *nativeToolHistory {
	return &nativeToolHistory{
		sessionID: sessionID,
		tools:     make(map[string]*protocol.Tool),
	}
}

func (h *nativeToolHistory) ensure(id string) *protocol.Tool {
	if tool, ok := h.tools[id]; ok {
		return tool
	}
	tool := &protocol.Tool{
		Id:        id,
		SessionId: h.sessionID,
		Status:    protocol.ToolStatusRunning,
	}
	h.tools[id] = tool
	h.order = append(h.order, id)
	return tool
}

func (h *nativeToolHistory) observe(message piMessage) {
	blocks := decodeContent(message.Content)
	switch message.Role {
	case "assistant":
		for _, block := range blocks {
			if block.Type != "toolCall" || block.Id == "" {
				continue
			}
			tool := h.ensure(block.Id)
			if message.Timestamp > 0 {
				tool.StartedAt = unixMilli(message.Timestamp)
			}
			if block.Name != "" {
				tool.Name = block.Name
			}
			if len(block.Arguments) > 0 {
				var input map[string]interface{}
				if json.Unmarshal(block.Arguments, &input) == nil {
					tool.Input = &input
				}
			}
		}
	case "toolResult":
		if message.ToolCallId == "" {
			return
		}
		tool := h.ensure(message.ToolCallId)
		if message.ToolName != "" {
			tool.Name = message.ToolName
		}
		if message.Timestamp > 0 {
			completed := unixMilli(message.Timestamp)
			tool.CompletedAt = &completed
			if tool.StartedAt.IsZero() {
				tool.StartedAt = completed
			}
		}
		if message.IsError {
			tool.Status = protocol.ToolStatusFailed
		} else {
			tool.Status = protocol.ToolStatusCompleted
		}

		content := make([]interface{}, 0, len(blocks))
		var images []protocol.InlineImage
		for _, block := range blocks {
			switch block.Type {
			case "text":
				if block.Text != "" {
					content = append(content, map[string]interface{}{
						"type": "text",
						"text": block.Text,
					})
				}
			case "image":
				if image := piImage(block); image != nil {
					images = append(images, *image)
				}
			}
		}
		if len(content) > 0 {
			tool.Result = &map[string]interface{}{"content": content}
		}
		if len(images) > 0 {
			tool.Images = &images
		}
		if message.IsError && tool.Error == nil && len(content) > 0 {
			if first, ok := content[0].(map[string]interface{}); ok {
				if text, ok := first["text"].(string); ok && strings.TrimSpace(text) != "" {
					tool.Error = &protocol.Error{
						Code:    protocol.ErrorCodeInternal,
						Message: boundText(text, maxToolErrorChars),
					}
				}
			}
		}
	}
}

func (h *nativeToolHistory) list() []protocol.Tool {
	result := make([]protocol.Tool, 0, len(h.order))
	for _, id := range h.order {
		if tool, ok := h.tools[id]; ok {
			result = append(result, *tool)
		}
	}
	return result
}
