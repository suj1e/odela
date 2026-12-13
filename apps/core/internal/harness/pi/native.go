package pi

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// maxNativeLine bounds one native session line. Pi session files embed full
// messages, so allow more than a live RPC frame.
const maxNativeLine = 8 << 20

// readTranscript rebuilds messages from Pi's native session JSONL. The file is
// the source of truth for resume; message ids are synthesized with the same
// rule the live adapter uses so ids stay stable across restart.
func readTranscript(ctx context.Context, path, sessionID string) ([]protocol.Message, error) {
	messages, _, _, err := readHistory(ctx, path, sessionID)
	return messages, err
}

// readHistory rebuilds both transcript messages and tool cards. Tool cards are
// not persisted as workspace messages: the native toolResult rows carry the
// images and result text, so resume must rebuild the Tool objects explicitly.
func readHistory(ctx context.Context, path, sessionID string) ([]protocol.Message, []protocol.Tool, []protocol.ShellExecution, error) {
	file, err := os.Open(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil, nil, fmt.Errorf("pi: native session file %s does not exist", path)
	}
	if err != nil {
		return nil, nil, nil, fmt.Errorf("pi: open session %s: %w", path, err)
	}
	defer file.Close()

	scanner := bufio.NewScanner(file)
	scanner.Buffer(make([]byte, 64*1024), maxNativeLine)
	ordinals := make(map[string]int)
	tools := newNativeToolHistory(sessionID)
	shells := newNativeShellHistory()
	var messages []protocol.Message
	for scanner.Scan() {
		if err := ctx.Err(); err != nil {
			return nil, nil, nil, err
		}
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		raw := nativeMessage(line)
		if len(raw) == 0 {
			continue
		}
		message, ok := decodeMessage(raw)
		if !ok {
			continue
		}
		tools.observe(message)
		shells.observe(message)
		id := nextMessageID(ordinals, message.Role, message.Timestamp)
		normalized, ok := workspaceMessage(sessionID, id, message, nil)
		if !ok {
			continue
		}
		messages = append(messages, normalized)
	}
	if err := scanner.Err(); err != nil {
		return nil, nil, nil, fmt.Errorf("pi: read session %s: %w", path, err)
	}
	return messages, tools.list(), shells.list(), nil
}

// nativeMessage extracts a message object from one session line. Pi stores
// messages either wrapped as {"type":"message","message":{...}} or bare.
func nativeMessage(line string) json.RawMessage {
	var entry struct {
		Type    string          `json:"type"`
		Role    string          `json:"role"`
		Message json.RawMessage `json:"message"`
	}
	if err := json.Unmarshal([]byte(line), &entry); err != nil {
		return nil
	}
	if len(entry.Message) > 0 {
		return entry.Message
	}
	if entry.Role != "" {
		return json.RawMessage(line)
	}
	return nil
}

// nextMessageID mirrors Process.allocateMessageID for transcript rebuilds.
func nextMessageID(ordinals map[string]int, role string, timestamp int64) string {
	key := fmt.Sprintf("%s-%d", role, timestamp)
	ordinal := ordinals[key]
	ordinals[key] = ordinal + 1
	return messageID(role, timestamp, ordinal)
}
