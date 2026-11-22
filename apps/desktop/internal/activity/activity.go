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
	// TranscriptID is the live harness id; empty means this row only has
	// captured task output and cannot be queried for a transcript.
	TranscriptID string
	// SessionFile is the harness-native transcript file for TranscriptID.
	SessionFile string
	Children    []Subagent
}
