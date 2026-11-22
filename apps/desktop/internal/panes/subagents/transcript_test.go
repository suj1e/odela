package subagents

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/activity"
	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

type transcriptSource struct{}

func (transcriptSource) Subagents() []activity.Subagent {
	return []activity.Subagent{{ID: "agent-1", Name: "agent-1", Agent: "scout", Status: "completed", Task: "inspect", TranscriptID: "agent-1"}}
}

type transcriptReader struct{}

func (transcriptReader) SubagentMessages(_ context.Context, id, sessionFile string, _ int) (client.SubagentTranscript, error) {
	text := "child says hello"
	return client.SubagentTranscript{Messages: []protocol.Message{{
		Id: "m1", SessionId: "s1", Role: protocol.MessageRoleAssistant,
		Parts: []protocol.MessagePart{{Id: "p1", Type: protocol.MessagePartTypeText, Text: &text}},
	}}}, nil
}

func TestAgentClickLoadsTranscript(t *testing.T) {
	pane := New(transcriptSource{}, transcriptReader{})
	tt := ui.NewTester(pane.View, 600, 600)
	if err := tt.Click("agent-1"); err != nil {
		t.Fatalf("select agent: %v", err)
	}
	time.Sleep(20 * time.Millisecond)
	tt.Frame()
	if !tt.HasText("child says hello") {
		t.Fatalf("texts %q missing transcript", tt.Texts())
	}
}

type failingTranscriptReader struct{}

func (failingTranscriptReader) SubagentMessages(context.Context, string, string, int) (client.SubagentTranscript, error) {
	return client.SubagentTranscript{}, errors.New("Unknown subagent or session file unavailable: agent-1")
}

func TestAgentTranscriptErrorOffersRetry(t *testing.T) {
	pane := New(transcriptSource{}, failingTranscriptReader{})
	tt := ui.NewTester(pane.View, 600, 500)
	if err := tt.Click("agent-1"); err != nil {
		t.Fatalf("select agent: %v", err)
	}
	time.Sleep(20 * time.Millisecond)
	tt.Frame()
	for _, want := range []string{"Transcript unavailable", "Unknown subagent", "Retry transcript"} {
		if !tt.HasText(want) {
			t.Fatalf("texts %q missing %q", tt.Texts(), want)
		}
	}
}
