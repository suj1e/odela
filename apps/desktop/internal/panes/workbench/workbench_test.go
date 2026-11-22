package workbench

import (
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/activity"
)

type source struct{ rows []activity.ToolRecord }

func (s source) ToolRecords() []activity.ToolRecord { return s.rows }

func TestTabsFilterRecords(t *testing.T) {
	pane := New(source{rows: []activity.ToolRecord{
		{Name: "recall", Category: "Memory", Status: "completed", Body: "remembered"},
		{Name: "checkpoint", Category: "Checkpoints", Status: "completed", Body: "saved"},
	}})
	tt := ui.NewTester(pane.View, 600, 500)
	if !tt.HasText("remembered") || tt.HasText("saved") {
		t.Fatalf("initial tab texts %q", tt.Texts())
	}
	if err := tt.Click("Checkpoints"); err != nil {
		t.Fatalf("switch tab: %v", err)
	}
	if !tt.HasText("saved") {
		t.Fatalf("texts %q missing checkpoint", tt.Texts())
	}
}
