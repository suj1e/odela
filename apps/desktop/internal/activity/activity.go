// Package activity is the read-only model behind the subagent pane.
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
