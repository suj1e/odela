package subagents

import (
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/activity"
)

type source struct{ rows []activity.Subagent }

func (s source) Subagents() []activity.Subagent { return s.rows }

func TestPaneShowsNestedAgents(t *testing.T) {
	pane := New(source{rows: []activity.Subagent{{
		ID: "worker", Name: "worker", Agent: "scout", Status: "completed", Task: "review",
		Children: []activity.Subagent{{Name: "child", Agent: "reviewer", Status: "failed"}},
	}}}, nil)
	tt := ui.NewTester(pane.View, 500, 500)
	for _, want := range []string{"worker", "scout", "review", "child", "reviewer", "failed"} {
		if !tt.HasText(want) {
			t.Fatalf("texts %q missing %q", tt.Texts(), want)
		}
	}
}

func TestPaneShowsCapturedOutputWithoutTranscript(t *testing.T) {
	pane := New(source{rows: []activity.Subagent{{
		ID: "ListDir", Name: "ListDir", Agent: "scout", Status: "completed",
		Task: "list files", Output: "src/\nREADME.md",
	}}}, nil)
	tt := ui.NewTester(pane.View, 600, 500)
	if err := tt.Click("ListDir"); err != nil {
		t.Fatalf("select agent: %v", err)
	}
	tt.Frame()
	for _, want := range []string{"Final output", "src/", "README.md"} {
		if !tt.HasText(want) {
			t.Fatalf("texts %q missing %q", tt.Texts(), want)
		}
	}
	if tt.HasText("Transcript unavailable") {
		t.Fatalf("unexpected transcript error: %q", tt.Texts())
	}
}
