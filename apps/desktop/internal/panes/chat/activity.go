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
			// Observed-only harnesses (Pi) have no child transcript handle.
			// Leave TranscriptID empty so the row stays informational instead
			// of opening a transcript request that cannot succeed.
			transcript := ""
			sessionFile := derefString(subagent.SessionFile)
			if sessionFile != "" {
				transcript = subagent.Id
			}
			out = append(out, activity.Subagent{
				ID: subagent.Id, Name: subagent.Id, Agent: subagent.Agent,
				Status: string(subagent.Status), Task: derefString(subagent.Task),
				CurrentTool: current, Context: context,
				TranscriptID: transcript, SessionFile: sessionFile,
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

func derefString(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}
