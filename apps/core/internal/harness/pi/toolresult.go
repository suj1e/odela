package pi

import (
	"encoding/json"
	"fmt"
	"strings"
)

const (
	// maxToolResultBytes keeps one tool result from bloating snapshots and IPC
	// frames. A 64 KiB result is already far larger than any tool card renders.
	maxToolResultBytes = 64 * 1024
	// maxToolErrorChars bounds the displayed error text, which can echo a whole
	// command output on failure.
	maxToolErrorChars = 4096
)

// normalizeToolPayload preserves Pi's tool result object while applying the
// three fidelity rules the workspace needs: MCP double nesting is unwrapped
// only when the result identifies its MCP server and tool, oversized payloads
// collapse into a bounded note, and non-object payloads stay dropped.
func normalizeToolPayload(raw json.RawMessage) *map[string]interface{} {
	result := decodeObject(raw)
	if result == nil {
		return nil
	}
	unwrapMCPDoubleNesting(*result)
	boundToolPayload(*result)
	return result
}

// unwrapMCPDoubleNesting promotes the inner MCP CallToolResult that Pi's MCP
// bridge can nest under structuredContent. It only fires when details name both
// the server and the tool and the nested structuredContent exists, so ordinary
// tool results are never rewritten.
func unwrapMCPDoubleNesting(result map[string]interface{}) {
	details, ok := result["details"].(map[string]interface{})
	if !ok {
		return
	}
	server, _ := details["server"].(string)
	tool, _ := details["tool"].(string)
	if server == "" || tool == "" {
		return
	}
	structured, ok := result["structuredContent"].(map[string]interface{})
	if !ok {
		return
	}
	nested, ok := structured["structuredContent"].(map[string]interface{})
	if !ok {
		return
	}
	result["structuredContent"] = nested
	if content, ok := structured["content"].([]interface{}); ok && len(content) > 0 {
		if current, ok := result["content"].([]interface{}); !ok || len(current) == 0 {
			result["content"] = content
		}
	}
	if isError, ok := structured["isError"].(bool); ok {
		if _, exists := result["isError"]; !exists {
			result["isError"] = isError
		}
	}
}

func boundToolPayload(result map[string]interface{}) {
	encoded, err := json.Marshal(result)
	if err != nil || len(encoded) <= maxToolResultBytes {
		return
	}
	note := fmt.Sprintf("Tool result omitted: %d bytes exceeds the %d-byte limit.",
		len(encoded), maxToolResultBytes)
	for key := range result {
		delete(result, key)
	}
	result["truncated"] = true
	result["note"] = note
	result["content"] = []interface{}{
		map[string]interface{}{"type": "text", "text": note},
	}
}

// toolErrorText extracts the harness's real failure text instead of replacing
// it with a generic message. Content comes first because that is what Pi tools
// and MCP servers print for the user; structured error fields are fallbacks.
func toolErrorText(payload *map[string]interface{}, frame *wireFrame) string {
	if payload != nil {
		result := *payload
		candidates := []string{
			textValue(result["errorMessage"]),
			toolContentText(result["content"]),
		}
		if details, ok := result["details"].(map[string]interface{}); ok {
			candidates = append(candidates,
				textValue(details["error"]),
				textValue(details["errorMessage"]),
				textValue(details["message"]),
			)
		}
		candidates = append(candidates, textValue(result["error"]))
		for _, candidate := range candidates {
			if candidate = strings.TrimSpace(candidate); candidate != "" {
				return boundText(candidate, maxToolErrorChars)
			}
		}
	}
	if len(frame.Error) > 0 {
		if text := strings.TrimSpace(frameError(frame.Error)); text != "" {
			return boundText(text, maxToolErrorChars)
		}
	}
	return "tool call failed"
}

// toolContentText joins text blocks from Pi's content union. Non-text blocks carry
// no displayable failure text and are skipped.
func toolContentText(value interface{}) string {
	switch typed := value.(type) {
	case string:
		return typed
	case []interface{}:
		var texts []string
		for _, block := range typed {
			object, ok := block.(map[string]interface{})
			if !ok {
				continue
			}
			if kind, _ := object["type"].(string); kind != "" && kind != "text" {
				continue
			}
			if text := strings.TrimSpace(textValue(object["text"])); text != "" {
				texts = append(texts, text)
			}
		}
		return strings.Join(texts, "\n")
	default:
		return ""
	}
}

// textValue reads a string or an object with a message/error field.
func textValue(value interface{}) string {
	switch typed := value.(type) {
	case string:
		return typed
	case map[string]interface{}:
		for _, key := range []string{"message", "errorMessage", "error"} {
			if text := textValue(typed[key]); text != "" {
				return text
			}
		}
	}
	return ""
}

func boundText(text string, limit int) string {
	runes := []rune(text)
	if len(runes) <= limit {
		return text
	}
	return string(runes[:limit]) + "…"
}
