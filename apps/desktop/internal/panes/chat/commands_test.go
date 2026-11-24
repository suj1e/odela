package chat

import (
	"strings"
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func TestSlashMenuListsAliasesAndInputHints(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	aliases := []string{"cmp", "c"}
	hint := "topic"
	compact := "Compact context"
	pane.commands = []protocol.SlashCommand{
		{Name: "compact", Source: "builtin", Aliases: &aliases, InputHint: &hint, Description: &compact},
		{Name: "review", Source: "agent"},
	}
	pane.prompt = "/cm"

	tt := ui.NewTester(pane.View, 800, 600)
	for _, want := range []string{"/compact", "/cmp", "<topic>", "Compact context"} {
		if !tt.HasText(want) {
			t.Fatalf("slash texts %q missing %q", tt.Texts(), want)
		}
	}
	if tt.HasText("/review") {
		t.Fatalf("slash menu did not filter review: %q", tt.Texts())
	}
}

func TestSlashMenuInsertsSubcommandAndKeepsArgs(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	fix := "Apply fixes"
	desc := "Review changes"
	keep := `(?P<keep>.*)`
	subs := []struct {
		Description *string `json:"description,omitempty"`
		Name        string  `json:"name"`
		Usage       *string `json:"usage,omitempty"`
	}{
		{Name: "fix", Description: &fix, Usage: &keep},
		{Name: "list"},
	}
	pane.commands = []protocol.SlashCommand{
		{Name: "review", Source: "agent", Description: &desc, Subcommands: &subs},
	}
	pane.prompt = "/re"

	tt := ui.NewTester(pane.View, 800, 600)
	for _, want := range []string{"/review fix", "/review list", "Apply fixes", `(?P<keep>.*)`} {
		if !tt.HasText(want) {
			t.Fatalf("slash texts %q missing %q", tt.Texts(), want)
		}
	}
	if err := tt.Click("Insert /review fix"); err != nil {
		t.Fatalf("complete subcommand: %v", err)
	}
	pane.mu.Lock()
	prompt := pane.prompt
	pane.mu.Unlock()
	if prompt != "/review fix " {
		t.Fatalf("prompt = %q, want /review fix ", prompt)
	}

	pane.prompt = "/review f keep this bug"
	tt.Frame()
	if err := tt.Click("Insert /review fix"); err != nil {
		t.Fatalf("complete subcommand with args: %v", err)
	}
	pane.mu.Lock()
	prompt = pane.prompt
	pane.mu.Unlock()
	if prompt != "/review fix keep this bug" {
		t.Fatalf("prompt = %q, want /review fix keep this bug", prompt)
	}
}

func TestSlashMenuHonorsUnsupportedCommandsCapability(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	capabilities := &protocol.HarnessCapabilities{Commands: false}
	if !pane.Seed(protocol.SessionSnapshot{
		Session:      protocol.Session{Id: "session-1"},
		Seq:          1,
		Capabilities: capabilities,
	}) {
		t.Fatal("Seed returned false")
	}
	pane.prompt = "/"
	if items := pane.slashItems(); len(items) != 0 {
		t.Fatalf("unsupported harness showed static commands: %+v", items)
	}
}

func TestSlashMenuKeepsTUICommandsOutOfCatalog(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventCommandsUpdated(protocol.EventCommandsUpdated{
			Seq: 1, SessionId: "session-1", Commands: []protocol.SlashCommand{},
			Type: protocol.EventTypeCommandsUpdated,
		})
	}))
	pane.prompt = "/"
	if items := pane.slashItems(); len(items) != 0 {
		t.Fatalf("empty catalog still listed %+v", items)
	}
	tt := ui.NewTester(pane.View, 800, 600)
	if tt.HasText("/skills") || tt.HasText("/compact") {
		t.Fatalf("TUI-only commands leaked: %q", tt.Texts())
	}
}

func TestSlashMenuHidesCompletedSubcommand(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	subs := []struct {
		Description *string `json:"description,omitempty"`
		Name        string  `json:"name"`
		Usage       *string `json:"usage,omitempty"`
	}{{Name: "fix"}}
	pane.commands = []protocol.SlashCommand{{Name: "review", Source: "agent", Subcommands: &subs}}
	pane.prompt = "/review fix"

	if items := pane.slashItems(); len(items) != 0 {
		t.Fatalf("completed subcommand kept the menu open: %+v", items)
	}
}

func TestQueueUpdateRendersChips(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventQueueUpdated(protocol.EventQueueUpdated{
			Seq: 2, SessionId: "session-1",
			Steering: []string{"Use the existing parser"},
			FollowUp: []string{"Then add tests"},
			Type:     protocol.EventTypeQueueUpdated,
		})
	}))
	tt := ui.NewTester(pane.View, 800, 600)
	if !tt.HasText(i18n.T("转向", "Steer")+" · Use the existing parser") ||
		!tt.HasText(i18n.T("后续", "Follow-up")+" · Then add tests") {
		t.Fatalf("queue texts = %q", tt.Texts())
	}
}

func TestCommandOutputRendersAndAppends(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	requestID := "prompt-7"
	for seq, text := range []string{"Model: magpie/auto", "Context: 42%"} {
		applyTest(pane, testEvent(t, func(e *protocol.Event) error {
			return e.FromEventCommandOutput(protocol.EventCommandOutput{
				Seq: seq + 1, SessionId: "session-1", RequestId: &requestID,
				Text: text, Type: protocol.EventTypeCommandOutput,
			})
		}))
	}

	pane.mu.Lock()
	outputs := make([]string, 0, len(pane.entries))
	for _, e := range pane.entries {
		if e.kind == entryCommandOutput {
			outputs = append(outputs, e.text)
		}
	}
	pane.mu.Unlock()
	if len(outputs) != 1 {
		t.Fatalf("command output cards = %d, want 1 merged card (%v)", len(outputs), outputs)
	}
	if outputs[0] != "Model: magpie/auto\nContext: 42%" {
		t.Fatalf("merged output = %q", outputs[0])
	}

	tt := ui.NewTester(pane.View, 800, 600)
	for _, want := range []string{"Model: magpie/auto", "Context: 42%", i18n.T("命令输出", "Command output")} {
		if !tt.HasText(want) {
			t.Fatalf("transcript texts %q missing %q", tt.Texts(), want)
		}
	}
}

func TestCommandCompletedClearsPendingState(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()

	if !pane.sendText("/compact") {
		t.Fatal("sendText returned false")
	}
	cmd := core.last(t)
	sent, err := cmd.AsCommandPrompt()
	if err != nil {
		t.Fatalf("prompt command: %v", err)
	}

	pane.mu.Lock()
	pending := pane.commandRequest
	pane.turnActive = true
	pane.abortSent = true
	pane.mu.Unlock()
	if pending == "" || pending != sent.Id {
		t.Fatalf("pending command = %q, want %q", pending, sent.Id)
	}

	var statuses []Status
	pane.SetStatusHandler(func(s Status) { statuses = append(statuses, s) })
	completed := testEvent(t, func(e *protocol.Event) error {
		return e.FromEventCommandCompleted(protocol.EventCommandCompleted{
			Seq: 2, SessionId: "session-1", RequestId: sent.Id,
			Status: protocol.CommandCompletionStatusCompleted, Type: protocol.EventTypeCommandCompleted,
		})
	})
	applyTest(pane, completed)
	pane.dispatchStatus(completed)

	pane.mu.Lock()
	active, aborted, request := pane.turnActive, pane.abortSent, pane.commandRequest
	pane.mu.Unlock()
	if active || aborted || request != "" {
		t.Fatalf("state after completion: active=%v aborted=%v request=%q", active, aborted, request)
	}
	if len(statuses) == 0 || statuses[len(statuses)-1] != StatusDone {
		t.Fatalf("statuses = %v, want final StatusDone", statuses)
	}
}

func TestCommandCompletedShowsError(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	pane.commandRequest = "prompt-9"
	message := "compact failed"
	completed := testEvent(t, func(e *protocol.Event) error {
		return e.FromEventCommandCompleted(protocol.EventCommandCompleted{
			Seq: 1, SessionId: "session-1", RequestId: "prompt-9", Message: &message,
			Status: protocol.CommandCompletionStatusError, Type: protocol.EventTypeCommandCompleted,
		})
	})
	applyTest(pane, completed)
	pane.dispatchStatus(completed)

	tt := ui.NewTester(pane.View, 800, 600)
	if !tt.HasText(message) {
		t.Fatalf("error texts %q missing %q", tt.Texts(), message)
	}
	pane.mu.Lock()
	request := pane.commandRequest
	pane.mu.Unlock()
	if request != "" {
		t.Fatalf("commandRequest = %q after error", request)
	}
}

func TestSessionUpdatedNotifiesHandler(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	title := "Harness title"
	model := "magpie/example"
	thinking := "max"
	var got SessionUpdate
	pane.SetSessionUpdateHandler(func(update SessionUpdate) { got = update })
	ev := testEvent(t, func(e *protocol.Event) error {
		return e.FromEventSessionUpdated(protocol.EventSessionUpdated{
			Seq: 3, SessionId: "session-1", Title: &title, Model: &model,
			ThinkingLevel: &thinking, Type: protocol.EventTypeSessionUpdated,
		})
	})
	applyTest(pane, ev)
	pane.dispatchSessionUpdate(ev)
	if got.Title != title || got.Model != model || got.Thinking != thinking {
		t.Fatalf("session update = %+v", got)
	}
}

func TestSessionUpdatedRefreshesMetadata(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	title := "Review changes"
	model := "magpie/auto/deepseek-v4.1-flash"
	thinking := "high"
	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventSessionUpdated(protocol.EventSessionUpdated{
			Seq: 3, SessionId: "session-1", Title: &title, Model: &model,
			ThinkingLevel: &thinking, Type: protocol.EventTypeSessionUpdated,
		})
	}))

	pane.mu.Lock()
	gotTitle, gotModel, gotThinking := pane.title, pane.meta.Model, pane.meta.Thinking
	pane.mu.Unlock()
	if gotTitle != title || gotModel != model || gotThinking != thinking {
		t.Fatalf("metadata = %q/%q/%q, want %q/%q/%q",
			gotTitle, gotModel, gotThinking, title, model, thinking)
	}
	tt := ui.NewTester(pane.View, 800, 600)
	if !tt.HasText(model) || !tt.HasText("High") {
		t.Fatalf("composer texts %q missing updated model or thinking", tt.Texts())
	}
	if strings.TrimSpace(pane.Title()) != title {
		t.Fatalf("pane title = %q, want %q", pane.Title(), title)
	}
}
