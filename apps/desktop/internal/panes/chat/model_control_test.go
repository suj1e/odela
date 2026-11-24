package chat

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

type modelPickerClientStub struct {
	captureClient
	result client.ModelPickerResult
	err    error
}

func (c *modelPickerClientStub) ModelPicker(context.Context, string, int) (client.ModelPickerResult, error) {
	return c.result, c.err
}

func TestModelPickerShowsActionableError(t *testing.T) {
	core := &modelPickerClientStub{err: errors.New("client: model picker: session: harness process is not running")}
	pane := New(core, "session-1")
	defer pane.Close()
	pane.SetMeta(Meta{Model: "deepseek-v4", Thinking: "low"})
	tt := ui.NewTester(pane.View, 900, 700)
	tt.Frame()
	if err := tt.Click("Model"); err != nil {
		t.Fatalf("open model: %v", err)
	}
	deadline := time.Now().Add(time.Second)
	for !tt.HasText("会话未运行") && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
		tt.Frame()
	}
	if !tt.HasText("会话未运行") {
		t.Fatalf("texts %q missing actionable error", tt.Texts())
	}
}

func TestModelPickerSelectsModelAndThinking(t *testing.T) {
	levels := []string{"off", "low", "medium", "high", "max"}
	core := &modelPickerClientStub{result: client.ModelPickerResult{
		Rows: []client.ModelPickerRow{
			{Provider: "commandcode", ID: "deepseek/deepseek-v4.1-flash", Name: "我爱大肥鱼", Roles: []client.ModelPickerRole{{Label: "routing group"}}, Thinking: levels, ThinkingLevel: "low", Current: true},
			{Provider: "zhipu", ID: "glm-5.3", Name: "GLM-5.3", Roles: []client.ModelPickerRole{{Label: "routing group"}}, Thinking: levels, ThinkingLevel: "low"},
		},
		Total: 2, ThinkingLevels: levels, ThinkingLevel: "low",
	}}
	pane := New(core, "session-1")
	defer pane.Close()
	pane.SetMeta(Meta{Model: "commandcode/deepseek/deepseek-v4.1-flash", Thinking: "low"})
	tt := ui.NewTester(pane.View, 900, 700)
	tt.Frame()
	if err := tt.Click("Model"); err != nil {
		t.Fatalf("open model: %v", err)
	}
	tt.Frame()
	deadline := time.Now().Add(time.Second)
	for !tt.HasText("GLM-5.3") && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
		tt.Frame()
	}
	if !tt.HasText("GLM-5.3") {
		t.Fatalf("texts %q missing picker rows", tt.Texts())
	}
	if err := tt.Click("Use model GLM-5.3"); err != nil {
		t.Fatalf("select model: %v", err)
	}
	tt.Frame()
	value, err := core.last(t).AsCommandModelSet()
	if err != nil || value.Model != "zhipu/glm-5.3" {
		t.Fatalf("model set = %+v, %v", value, err)
	}
	if pane.meta.Model != "zhipu/glm-5.3" {
		t.Fatalf("meta model = %q", pane.meta.Model)
	}
	tt.Key(0, ui.KeyEscape)
	tt.Frame()
	if err := tt.Click("Reasoning"); err != nil {
		t.Fatalf("open reasoning: %v", err)
	}
	tt.Frame()
	if err := tt.Click("自动选择推理等级"); err != nil {
		t.Fatalf("toggle auto: %v", err)
	}
	tt.Frame()
	if got := thinkingCommand(t, core.last(t)).Level; got != protocol.ThinkingLevelAuto {
		t.Fatalf("thinking = %q, want auto", got)
	}
	if pane.meta.Thinking != "auto" {
		t.Fatalf("meta thinking = %q, want auto", pane.meta.Thinking)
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
