package chat

import (
	"fmt"

	"github.com/suj1e/odela/apps/desktop/internal/activity"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Subagents returns the task agents visible in the current transcript.
func (p *Pane) Subagents() []activity.Subagent {
	p.mu.Lock()
	live := make([]protocol.Subagent, 0, len(p.subagents))
	for _, subagent := range p.subagents {
		live = append(live, subagent)
	}
	entries := append([]entry(nil), p.entries...)
	p.mu.Unlock()
	if len(live) > 0 {
		out := make([]activity.Subagent, 0, len(live))
		for _, subagent := range live {
			current := ""
			if subagent.CurrentTool != nil {
				current = *subagent.CurrentTool
			}
			context := ""
			if subagent.ContextTokens != nil && subagent.ContextWindow != nil {
				context = fmt.Sprintf("%d/%d", *subagent.ContextTokens, *subagent.ContextWindow)
			}
			out = append(out, activity.Subagent{
				ID: subagent.Id, Name: subagent.Id, Agent: subagent.Agent,
				Status: string(subagent.Status), Task: derefString(subagent.Task),
				CurrentTool: current, Context: context,
			})
		}
		return out
	}
	var out []activity.Subagent
	for _, e := range entries {
		if e.kind != entryTool || (e.toolName != "task" && e.toolName != "wait") {
			continue
		}
		out = append(out, subagentRows(e)...)
	}
	return out
}

func subagentRows(e entry) []activity.Subagent {
	results := taskResults(e.toolResult)
	if len(results) == 0 {
		for _, task := range taskItems(e.toolInput) {
			results = append(results, taskResult{
				name: task.name, agent: task.agent,
				task: task.prompt, status: "pending",
			})
		}
	}
	return convertTaskResults(results)
}

func convertTaskResults(results []taskResult) []activity.Subagent {
	out := make([]activity.Subagent, 0, len(results))
	for _, result := range results {
		out = append(out, activity.Subagent{
			ID: result.name, Name: result.name, Agent: result.agent,
			Status: result.status, Task: result.task, Output: result.output,
			Children: convertTaskResults(result.children),
		})
	}
	return out
}

// Jobs returns running tools and explicitly asynchronous task records.
func (p *Pane) Jobs() []activity.Job {
	p.mu.Lock()
	entries := append([]entry(nil), p.entries...)
	live := make(map[string]protocol.Subagent, len(p.subagents))
	for id, subagent := range p.subagents {
		live[id] = subagent
	}
	p.mu.Unlock()
	var out []activity.Job
	for _, e := range entries {
		if e.kind != entryTool {
			continue
		}
		job, ok := jobRow(e)
		if !ok {
			continue
		}
		if isTaskJob(e) {
			subagent, liveJob := live[job.ID]
			if !liveJob || terminalSubagent(subagent.Status) {
				// A task job without a live child is a stale cache entry after a
				// core restart; the live subagent stream is its only authority.
				continue
			}
		}
		out = append(out, job)
	}
	return out
}

func terminalSubagent(status protocol.SubagentStatus) bool {
	return status == protocol.SubagentStatusCompleted ||
		status == protocol.SubagentStatusFailed ||
		status == protocol.SubagentStatusAborted
}

func jobRow(e entry) (activity.Job, bool) {
	async := false
	jobID, jobState := "", ""
	if e.toolResult != nil {
		if details, ok := e.toolResult["details"].(map[string]interface{}); ok {
			if job, ok := details["async"].(map[string]interface{}); ok {
				async = true
				jobID = stringValue(job, "jobId")
				jobState = stringValue(job, "state")
			}
		}
	}
	if e.toolStatus != "running" && !async {
		return activity.Job{}, false
	}
	command := ""
	if e.toolInput != nil {
		command = stringValue(e.toolInput, "command", "task", "prompt", "code")
	}
	output := toolOutputText(e.toolResult, e.toolPartial)
	status := e.toolStatus
	if jobState != "" {
		status = jobState
	}
	id := e.toolID
	if jobID != "" {
		id = jobID
	}
	return activity.Job{
		ID: id, Name: e.toolName, Command: command,
		Status: status, Output: output,
	}, true
}

// ToolRecords exposes completed tool results to the workbench pane.
func (p *Pane) ToolRecords() []activity.ToolRecord {
	p.mu.Lock()
	entries := append([]entry(nil), p.entries...)
	p.mu.Unlock()
	out := make([]activity.ToolRecord, 0)
	for _, e := range entries {
		if e.kind != entryTool {
			continue
		}
		category := toolCategory(e.toolName)
		if category == "" {
			continue
		}
		out = append(out, activity.ToolRecord{
			ID: e.toolID, Name: e.toolName, Category: category, Status: e.toolStatus,
			Title: toolSubject(e.toolInput), Body: toolOutputText(e.toolResult, e.toolPartial),
		})
	}
	return out
}

func toolCategory(name string) string {
	switch name {
	case "memory_edit", "retain", "recall", "reflect", "learn":
		return "Memory"
	case "manage_skill":
		return "Skills"
	case "checkpoint", "rewind":
		return "Checkpoints"
	case "security_scan":
		return "Security"
	case "web_search":
		return "Web"
	case "github":
		return "GitHub"
	case "lsp":
		return "Code"
	}
	return ""
}

func derefString(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

func isTaskJob(e entry) bool {
	if e.toolResult == nil {
		return false
	}
	details, ok := e.toolResult["details"].(map[string]interface{})
	if !ok {
		return false
	}
	async, ok := details["async"].(map[string]interface{})
	return ok && stringValue(async, "type") == "task"
}
