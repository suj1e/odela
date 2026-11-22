// Package activity is the read-only model behind the activity panes. Chat
// derives it from tool results; the subagent and jobs panes only display it.
package activity

// Subagent is one child agent and its captured result.
type Subagent struct {
	ID          string
	Name        string
	Agent       string
	Status      string
	Task        string
	Output      string
	CurrentTool string
	Context     string
	Children    []Subagent
}

// Job is a background tool call.
type Job struct {
	ID      string
	Name    string
	Command string
	Status  string
	Output  string
}
