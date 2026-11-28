package pi

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

const (
	asyncSubagentWidget = "subagent-async"
	asyncSubagentPrefix = "PI_SUBAGENT_ASYNC_JSON:"
	maxSubagentSummary  = 500
)

// subagentToolPayload is the part of the `subagent` tool result this adapter
// observes. Sync children arrive in results; async runs only expose asyncId.
type subagentToolPayload struct {
	Details struct {
		Results []syncSubagentResult `json:"results"`
		AsyncID string               `json:"asyncId"`
	} `json:"details"`
}

type syncSubagentResult struct {
	Id           string          `json:"id"`
	Name         string          `json:"name"`
	Agent        string          `json:"agent"`
	Task         string          `json:"task"`
	Description  string          `json:"description"`
	Model        string          `json:"model"`
	Finished     *bool           `json:"finished"`
	StopReason   string          `json:"stopReason"`
	ExitCode     *int            `json:"exitCode"`
	Error        string          `json:"error"`
	ErrorMessage string          `json:"errorMessage"`
	Messages     json.RawMessage `json:"messages"`
}

// observeSyncSubagents maps the `subagent` tool's inline results to
// subagent.updated events. Pi exposes no wait/close/fork or child transcript
// handle here, so the adapter only reports observed state.
func (p *Process) observeSyncSubagents(toolCallID, parentToolID string, raw json.RawMessage) {
	var payload subagentToolPayload
	if json.Unmarshal(raw, &payload) != nil || len(payload.Details.Results) == 0 {
		return
	}
	seen := make(map[string]int, len(payload.Details.Results))
	for index, row := range payload.Details.Results {
		id := strings.TrimSpace(row.Id)
		if id == "" {
			id = strings.TrimSpace(row.Name)
		}
		if id == "" {
			id = fmt.Sprintf("%s-%d", toolCallID, index)
		}
		if count := seen[id]; count > 0 {
			id = fmt.Sprintf("%s-%d", id, index)
		}
		seen[id]++

		agent := strings.TrimSpace(row.Agent)
		if agent == "" {
			agent = "subagent"
		}
		subagent := protocol.Subagent{
			Id:        id,
			Agent:     agent,
			Status:    syncSubagentStatus(row),
			UpdatedAt: p.now().UTC(),
		}
		if toolCallID != "" {
			subagent.ParentToolCallId = new(toolCallID)
		}
		if parentToolID != "" {
			subagent.ParentToolId = new(parentToolID)
		}
		task := strings.TrimSpace(row.Task)
		if task == "" {
			task = strings.TrimSpace(row.Description)
		}
		if task != "" {
			subagent.Task = &task
		}
		if summary := subagentResultSummary(row); summary != "" {
			subagent.Description = &summary
		}
		indexValue := index
		subagent.Index = &indexValue
		p.emit(protocol.EventSubagentUpdated{
			ProtocolVersion: protocol.V1,
			SessionId:       p.sessionID,
			Subagent:        subagent,
			Type:            protocol.EventTypeSubagentUpdated,
		})
	}
}

// syncSubagentStatus prefers an explicit state/stop reason and only then
// infers from finished/exitCode. interrupted coerces to aborted and waiting to
// pending because the frozen contract has no such enum members.
func syncSubagentStatus(row syncSubagentResult) protocol.SubagentStatus {
	state := strings.ToLower(strings.TrimSpace(row.StopReason))
	if state == "" {
		state = strings.ToLower(strings.TrimSpace(row.Error))
	}
	switch state {
	case "aborted", "cancelled", "canceled", "interrupted", "stopped":
		return protocol.SubagentStatusAborted
	case "failed", "error", "rejected":
		return protocol.SubagentStatusFailed
	case "completed", "complete", "finished":
		return protocol.SubagentStatusCompleted
	case "pending", "queued":
		return protocol.SubagentStatusPending
	case "running", "active":
		return protocol.SubagentStatusRunning
	}
	if row.Error != "" || row.ErrorMessage != "" || (row.ExitCode != nil && *row.ExitCode != 0) {
		return protocol.SubagentStatusFailed
	}
	if row.Finished != nil {
		if *row.Finished {
			return protocol.SubagentStatusCompleted
		}
		return protocol.SubagentStatusRunning
	}
	if row.StopReason != "" || row.ExitCode != nil {
		return protocol.SubagentStatusCompleted
	}
	return protocol.SubagentStatusRunning
}

// subagentResultSummary takes the last assistant text the extension captured,
// mirroring T3's progress/result presentation without promising a transcript.
func subagentResultSummary(row syncSubagentResult) string {
	var messages []piMessage
	if len(row.Messages) > 0 {
		_ = json.Unmarshal(row.Messages, &messages)
	}
	for index := len(messages) - 1; index >= 0; index-- {
		if messages[index].Role != "assistant" {
			continue
		}
		for _, block := range decodeContent(messages[index].Content) {
			if block.Type != "text" {
				continue
			}
			if text := strings.TrimSpace(block.Text); text != "" {
				return boundText(text, maxSubagentSummary)
			}
		}
	}
	return ""
}

// asyncSubagentWidgetPayload is the JSON embedded in PI_SUBAGENT_ASYNC_JSON
// widget lines. The run wrapper is tolerated because pi-subagents has emitted
// both a run list and a bare child list.
type asyncSubagentWidgetPayload struct {
	Runs     []asyncSubagentRun   `json:"runs"`
	Children []asyncSubagentChild `json:"children"`
}

type asyncSubagentRun struct {
	Id       string               `json:"id"`
	Children []asyncSubagentChild `json:"children"`
}

type asyncSubagentChild struct {
	Id          string `json:"id"`
	Kind        string `json:"kind"`
	Agent       string `json:"agent"`
	State       string `json:"state"`
	Task        string `json:"task"`
	Description string `json:"description"`
	Progress    string `json:"progress"`
}

// handleSubagentWidget observes pi-subagents' async widget. It never drives
// the run: only state visible in the widget is reported.
func (p *Process) handleSubagentWidget(frame *wireFrame) {
	if len(frame.WidgetLines) == 0 {
		p.subagentStates = make(map[string]string)
		return
	}
	if p.subagentStates == nil {
		p.subagentStates = make(map[string]string)
	}
	for _, line := range frame.WidgetLines {
		trimmed := strings.TrimSpace(line)
		if !strings.HasPrefix(trimmed, asyncSubagentPrefix) {
			continue
		}
		payloadText := strings.TrimSpace(strings.TrimPrefix(trimmed, asyncSubagentPrefix))
		if payloadText == "" {
			continue
		}
		var payload asyncSubagentWidgetPayload
		if json.Unmarshal([]byte(payloadText), &payload) != nil {
			continue
		}
		for _, run := range payload.Runs {
			for _, child := range run.Children {
				p.observeAsyncSubagent(child)
			}
		}
		for _, child := range payload.Children {
			p.observeAsyncSubagent(child)
		}
	}
}

func (p *Process) observeAsyncSubagent(child asyncSubagentChild) {
	id := strings.TrimSpace(child.Id)
	if id == "" {
		return
	}
	status := asyncSubagentStatus(child.State)
	agent := strings.TrimSpace(child.Agent)
	if agent == "" {
		agent = "subagent"
	}
	task := strings.TrimSpace(child.Task)
	description := strings.TrimSpace(child.Description)
	if description == "" {
		description = strings.TrimSpace(child.Progress)
	}
	key := strings.Join([]string{id, agent, string(status), task, description}, "\x00")
	if p.subagentStates[id] == key {
		return
	}
	p.subagentStates[id] = key
	subagent := protocol.Subagent{
		Id:        id,
		Agent:     agent,
		Status:    status,
		UpdatedAt: p.now().UTC(),
	}
	if task != "" {
		subagent.Task = &task
	}
	if description != "" {
		description = boundText(description, maxSubagentSummary)
		subagent.Description = &description
	}
	p.emit(protocol.EventSubagentUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Subagent:        subagent,
		Type:            protocol.EventTypeSubagentUpdated,
	})
}

// asyncSubagentStatus maps pi-subagents run states onto the frozen workspace
// enum. "waiting" has no contract member and maps to pending (waiting on a
// dependency), while "interrupted" maps to aborted.
func asyncSubagentStatus(state string) protocol.SubagentStatus {
	switch strings.ToLower(strings.TrimSpace(state)) {
	case "queued", "pending", "paused", "waiting":
		return protocol.SubagentStatusPending
	case "complete", "completed", "partial":
		return protocol.SubagentStatusCompleted
	case "failed", "rejected", "error":
		return protocol.SubagentStatusFailed
	case "stopped", "cancelled", "canceled", "interrupted", "aborted":
		return protocol.SubagentStatusAborted
	default:
		return protocol.SubagentStatusRunning
	}
}
