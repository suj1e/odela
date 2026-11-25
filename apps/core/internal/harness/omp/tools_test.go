package omp

import (
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestToolStartCarriesIntent(t *testing.T) {
	p := newProcess("s-test", nil, nil, nil)
	tool := p.buildTool(&wireFrame{
		Type:       "tool_execution_start",
		ToolCallId: "call-1",
		ToolName:   "read",
		Intent:     "Reading release check main flow",
	}, protocol.ToolStatusRunning)
	if tool.Intent == nil || *tool.Intent != "Reading release check main flow" {
		t.Fatalf("intent = %v", tool.Intent)
	}

	blank := p.buildTool(&wireFrame{ToolCallId: "call-2", ToolName: "read", Intent: "  "}, protocol.ToolStatusRunning)
	if blank.Intent != nil {
		t.Fatalf("blank intent = %q, want nil", *blank.Intent)
	}
}

func TestToolStartFallsBackToArgumentIntent(t *testing.T) {
	p := newProcess("s-test", nil, nil, nil)
	tool := p.buildTool(&wireFrame{
		Type:       "tool_execution_start",
		ToolCallId: "call-3",
		ToolName:   "read",
		Args:       []byte(`{"path":"agent-autoloop","i":"Listing repo root"}`),
	}, protocol.ToolStatusRunning)
	if tool.Intent == nil || *tool.Intent != "Listing repo root" {
		t.Fatalf("intent = %v", tool.Intent)
	}
}
