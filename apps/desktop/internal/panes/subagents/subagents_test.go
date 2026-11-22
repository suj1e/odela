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
