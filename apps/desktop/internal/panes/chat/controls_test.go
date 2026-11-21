package chat

import (
	"testing"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func TestThinkingChipCyclesAndSends(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	pane.SetMeta(Meta{Thinking: "low"})
	tt := ui.NewTester(pane.View, 900, 700)
	tt.Frame()

	if err := tt.Click("Thinking level"); err != nil {
		t.Fatalf("click thinking: %v", err)
	}
	resp := thinkingCommand(t, core.last(t))
	if resp.Level != protocol.ThinkingLevelMedium || resp.SessionId != "session-1" {
		t.Fatalf("thinking = %+v", resp)
	}
	if pane.meta.Thinking != "medium" {
		t.Fatalf("meta thinking = %q", pane.meta.Thinking)
	}
	tt.Frame()
	if !tt.HasText("Medium") {
		t.Fatalf("texts %q missing Medium", tt.Texts())
	}
	if err := tt.Click("Thinking level"); err != nil {
		t.Fatalf("click thinking again: %v", err)
	}
	if got := thinkingCommand(t, core.last(t)).Level; got != protocol.ThinkingLevelHigh {
		t.Fatalf("level = %q, want high", got)
	}
}

func thinkingCommand(t *testing.T, cmd protocol.Command) protocol.CommandThinkingSet {
	t.Helper()
	value, err := cmd.AsCommandThinkingSet()
	if err != nil {
		t.Fatalf("not thinking.set: %v", err)
	}
	return value
}

func TestModelChipSetsRealModelID(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	pane.SetMeta(Meta{Model: "deepseek-v4"})
	tt := ui.NewTester(pane.View, 900, 700)
	tt.Frame()
	if !tt.HasText("deepseek-v4") {
		t.Fatalf("texts %q missing snapshot model", tt.Texts())
	}
	if err := tt.Click("Model"); err != nil {
		t.Fatalf("open model: %v", err)
	}
	tt.Frame()
	if !tt.HasText("Model") {
		t.Fatalf("popover missing: %q", tt.Texts())
	}
	pane.modelDraft = "claude-sonnet"
	if err := tt.Click("设置"); err != nil {
		t.Fatalf("set model: %v", err)
	}
	tt.Frame()
	value, err := core.last(t).AsCommandModelSet()
	if err != nil {
		t.Fatalf("not model.set: %v", err)
	}
	if value.Model != "claude-sonnet" || value.SessionId != "session-1" {
		t.Fatalf("model set = %+v", value)
	}
	if pane.meta.Model != "claude-sonnet" {
		t.Fatalf("meta model = %q", pane.meta.Model)
	}
}

func TestSlashMenuInsertsCommand(t *testing.T) {
	pane := New(&captureClient{}, "session-1")
	defer pane.Close()
	pane.prompt = "/"
	tt := ui.NewTester(pane.View, 900, 700)
	tt.Frame()
	for _, cmd := range []string{"/compact", "/resume", "/model", "/skills"} {
		if !tt.HasText(cmd) {
			t.Fatalf("texts %q missing %q", tt.Texts(), cmd)
		}
	}
	if err := tt.Click("/skills"); err != nil {
		t.Fatalf("insert skill: %v", err)
	}
	tt.Frame()
	if pane.prompt != "/skills " {
		t.Fatalf("prompt = %q", pane.prompt)
	}
}

func TestAttachInsertsPath(t *testing.T) {
	pane := New(&captureClient{}, "session-1")
	defer pane.Close()
	pane.SetFilePicker(func() (string, error) { return "/tmp/screenshot.png", nil })
	tt := ui.NewTester(pane.View, 900, 700)
	tt.Frame()
	if err := tt.Click("Attach file"); err != nil {
		t.Fatalf("attach: %v", err)
	}
	tt.Frame()
	if pane.prompt != "/tmp/screenshot.png" {
		t.Fatalf("prompt = %q", pane.prompt)
	}
}

func TestContextChipShowsUsage(t *testing.T) {
	pane := New(&captureClient{}, "session-1")
	defer pane.Close()
	pane.SetMeta(Meta{ContextTokens: 12300, ContextWindow: 128000, ContextPercent: 9.6})
	tt := ui.NewTester(pane.View, 900, 700)
	tt.Frame()
	if !tt.HasText("12.3k / 128.0k · 10%") {
		t.Fatalf("texts %q missing context usage", tt.Texts())
	}
}
