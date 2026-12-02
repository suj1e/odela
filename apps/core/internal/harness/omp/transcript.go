package omp

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// nativeEntry is one line of OMP's native session file. Only message entries
// and their stable entry ids are used by ReadTranscript.
type nativeEntry struct {
	Type    string     `json:"type"`
	Id      string     `json:"id"`
	Message *omMessage `json:"message"`
}

// ReadTranscript rebuilds workspace messages from the native session file.
// OMP's live frames do not carry stable ids; native entry ids do.
func (a *Adapter) ReadTranscript(ctx context.Context, record protocol.Session) ([]protocol.Message, error) {
	if record.NativeSessionFile == nil || *record.NativeSessionFile == "" {
		return nil, nil
	}
	payload, err := os.ReadFile(*record.NativeSessionFile)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}
	entries, err := parseNativeEntries(payload)
	if err != nil {
		return nil, fmt.Errorf("omp: parse native session: %w", err)
	}
	messages := make([]protocol.Message, 0, len(entries))
	for index, entry := range entries {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		if entry.Type != "message" || entry.Message == nil {
			continue
		}
		id := entry.Id
		if id == "" {
			id = fmt.Sprintf("entry-%d", index)
		}
		message := transcriptMessage(record.Id, id, *entry.Message)
		if message != nil {
			messages = append(messages, *message)
		}
	}
	return messages, nil
}

func parseNativeEntries(payload []byte) ([]nativeEntry, error) {
	trimmed := bytes.TrimSpace(payload)
	if len(trimmed) == 0 {
		return nil, nil
	}
	if trimmed[0] == '[' {
		var entries []nativeEntry
		if err := json.Unmarshal(trimmed, &entries); err != nil {
			return nil, err
		}
		return entries, nil
	}
	var entries []nativeEntry
	for _, line := range bytes.Split(trimmed, []byte("\n")) {
		line = bytes.TrimSpace(line)
		if len(line) == 0 {
			continue
		}
		var entry nativeEntry
		if err := json.Unmarshal(line, &entry); err != nil {
			return nil, err
		}
		entries = append(entries, entry)
	}
	return entries, nil
}

func transcriptMessage(sessionID, messageID string, message omMessage) *protocol.Message {
	parts := make([]protocol.MessagePart, 0, len(message.Content))
	for index, content := range message.Content {
		part := protocol.MessagePart{Id: fmt.Sprintf("%s-p%d", messageID, index)}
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
			toolCallID := content.Id
			part.Type = protocol.MessagePartTypeTool
			part.ToolCallId = &toolCallID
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
	return &protocol.Message{
		Id:        messageID,
		SessionId: sessionID,
		Role:      messageRole(message.Role),
		Parts:     parts,
		CreatedAt: createdAt,
		Usage:     usageFromOMP(message.Usage),
	}
}
