package jobs

import (
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/activity"
)

type source struct{ rows []activity.Job }

func (s source) Jobs() []activity.Job { return s.rows }

func TestPaneShowsJobs(t *testing.T) {
	pane := New(source{rows: []activity.Job{{Name: "bash", Command: "sleep 30", Status: "running", Output: "waiting"}}})
	tt := ui.NewTester(pane.View, 500, 500)
	for _, want := range []string{"bash", "sleep 30", "running", "waiting"} {
		if !tt.HasText(want) {
			t.Fatalf("texts %q missing %q", tt.Texts(), want)
		}
	}
}
