package chat

import (
	"encoding/base64"
	"os"
	"path/filepath"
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

func promptCommand(t *testing.T, cmd protocol.Command) protocol.CommandPrompt {
	t.Helper()
	value, err := cmd.AsCommandPrompt()
	if err != nil {
		t.Fatalf("not a prompt: %v", err)
	}
	return value
}

func TestEnterSendsOnceAndClears(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	tt := ui.NewTester(pane.View, 900, 700)
	tt.Frame()
	if err := tt.Click("Message"); err != nil {
		t.Fatalf("focus composer: %v", err)
	}
	tt.Type("hello")
	tt.Key(0, ui.KeyEnter)
	tt.Frame()
	if core.count() != 1 {
		t.Fatalf("commands = %d, want 1", core.count())
	}
	if got := promptCommand(t, core.last(t)).Text; got != "hello" {
		t.Fatalf("prompt text = %q", got)
	}
	if pane.prompt != "" {
		t.Fatalf("draft = %q, want cleared", pane.prompt)
	}
}

func TestShiftEnterDoesNotSend(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	tt := ui.NewTester(pane.View, 900, 700)
	tt.Frame()
	if err := tt.Click("Message"); err != nil {
		t.Fatalf("focus composer: %v", err)
	}
	tt.Type("line one")
	tt.Key(ui.Shift, ui.KeyEnter)
	tt.Frame()
	if core.count() != 0 {
		t.Fatalf("Shift+Enter sent %d commands", core.count())
	}
	if pane.prompt == "" {
		t.Fatal("Shift+Enter cleared the draft")
	}
}

func TestClickSendAndEmptyDraft(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	tt := ui.NewTester(pane.View, 900, 700)
	tt.Frame()

	pane.prompt = "   "
	if err := tt.Click("发送"); err != nil {
		t.Fatalf("click empty send: %v", err)
	}
	tt.Frame()
	if core.count() != 0 {
		t.Fatalf("empty draft sent %d commands", core.count())
	}

	pane.prompt = "from button"
	if err := tt.Click("发送"); err != nil {
		t.Fatalf("click send: %v", err)
	}
	tt.Frame()
	if core.count() != 1 {
		t.Fatalf("commands = %d, want 1", core.count())
	}
	if got := promptCommand(t, core.last(t)).Text; got != "from button" {
		t.Fatalf("prompt = %q", got)
	}
	if pane.prompt != "" {
		t.Fatalf("draft = %q, want cleared", pane.prompt)
	}
}

func TestPermissionModeCommand(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	pane.setApproval("yolo")
	value, err := core.last(t).AsCommandSessionApproval()
	if err != nil {
		t.Fatal(err)
	}
	if value.Mode != "yolo" || value.SessionId != "session-1" {
		t.Fatalf("approval command = %+v", value)
	}
}

func TestComposerHistoryAndDoubleEscape(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	tt := ui.NewTester(pane.View, 800, 600)
	tt.Frame()
	if err := tt.Click("Message"); err != nil {
		t.Fatalf("focus composer: %v", err)
	}
	tt.Type("first message")
	tt.Key(0, ui.KeyEnter)
	tt.Frame()
	if got := pane.prompt; got != "" {
		t.Fatalf("prompt after send = %q; history=%v", got, pane.history)
	}
	tt.Key(0, ui.KeyUp)
	tt.Frame()
	if got := pane.prompt; got != "first message" {
		t.Fatalf("up history = %q; history=%v", got, pane.history)
	}
	tt.Key(0, ui.KeyDown)
	tt.Frame()
	if got := pane.prompt; got != "" {
		t.Fatalf("down history = %q", got)
	}

	applyTest(pane, testEvent(t, func(e *protocol.Event) error {
		return e.FromEventTurnStarted(protocol.EventTurnStarted{
			Seq: 1, SessionId: "session-1", TurnId: "turn-1", Type: protocol.EventTypeTurnStarted,
		})
	}))
	tt.Frame()
	tt.Key(0, ui.KeyEscape)
	tt.Key(0, ui.KeyEscape)
	tt.Frame()
	if got, err := core.last(t).AsCommandAbort(); err != nil || got.SessionId != "session-1" {
		t.Fatalf("abort = %+v, %v", got, err)
	}
}

func TestLocalPredictionCompletesWord(t *testing.T) {
	if got := localPrediction("fix the si", []string{"fix the sidebar"}); got != "debar" {
		t.Fatalf("local prediction = %q", got)
	}
	if got := localPrediction("fix the ", []string{"fix the sidebar"}); got != "" {
		t.Fatalf("prediction after space = %q", got)
	}
}

func TestNativeSlashMenuFiltersAndCompletes(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	source := "agent"
	description := "Review changes"
	pane.commands = []protocol.SlashCommand{
		{Name: "compact", Source: source, Description: new("Compact context")},
		{Name: "review", Source: source, Description: &description},
	}
	pane.prompt = "/re"
	tt := ui.NewTester(pane.View, 800, 600)
	if !tt.HasText("/review") || tt.HasText("/compact") {
		t.Fatalf("native slash menu texts = %q", tt.Texts())
	}
	if err := tt.Click("Insert /review"); err != nil {
		t.Fatalf("complete slash: %v", err)
	}
	pane.mu.Lock()
	prompt := pane.prompt
	pane.mu.Unlock()
	if prompt != "/review " {
		t.Fatalf("prompt = %q, want /review ", prompt)
	}
}

func TestSlashMenuArrowMovesSelection(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	pane.commands = []protocol.SlashCommand{{Name: "one", Source: "x"}, {Name: "two", Source: "x"}}
	pane.prompt = "/"
	tt := ui.NewTester(pane.View, 800, 600)
	if err := tt.Click("Message"); err != nil {
		t.Fatalf("focus composer: %v", err)
	}
	tt.Key(0, ui.KeyDown)
	pane.mu.Lock()
	index := pane.slashIndex
	pane.mu.Unlock()
	if index != 1 {
		t.Fatalf("slash index = %d, want 1", index)
	}
}

func TestHarnessWelcomeIdentities(t *testing.T) {
	cases := []struct {
		harness string
		want    []string
	}{
		{"omp", []string{"omp", "AI CODING AGENT", "OMP"}},
		{"pi", []string{"pi", "minimal coding agent", "Pi"}},
	}
	for _, tc := range cases {
		pane := New(quietClient{}, "session-1")
		pane.mu.Lock()
		pane.commands = []protocol.SlashCommand{{Name: "compact", Source: "builtin"}}
		pane.mu.Unlock()
		pane.SetMeta(Meta{Harness: tc.harness})
		tt := ui.NewTester(pane.View, 800, 600)
		for _, want := range tc.want {
			if !tt.HasText(want) {
				t.Fatalf("%s welcome texts %q missing %q", tc.harness, tt.Texts(), want)
			}
		}
		pane.Close()
	}
}

func TestComposerAcceptsDroppedFiles(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	tt := ui.NewTester(pane.View, 800, 600)
	rect, ok := tt.Find("Message")
	if !ok {
		t.Fatal("composer not found")
	}
	if !tt.DropFiles(rect.X+rect.W/2, rect.Y+rect.H/2, "/tmp/one.png", "/tmp/two.pdf") {
		t.Fatal("composer did not take dropped files")
	}
	tt.Frame()
	pane.mu.Lock()
	prompt := pane.prompt
	pane.mu.Unlock()
	if prompt != "/tmp/one.png /tmp/two.pdf" {
		t.Fatalf("prompt = %q", prompt)
	}
}

func TestComposerPreviewsImageAttachments(t *testing.T) {
	data, err := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "one.png")
	if err := os.WriteFile(path, data, 0o600); err != nil {
		t.Fatal(err)
	}
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	pane.attachPaths([]string{path})
	pane.mu.Lock()
	images := len(pane.images)
	prompt := pane.prompt
	pane.mu.Unlock()
	if images != 1 || prompt != "#1" {
		t.Fatalf("images=%d prompt=%q", images, prompt)
	}
	tt := ui.NewTester(pane.View, 800, 600)
	if !tt.HasText("#1") {
		t.Fatalf("texts %q missing image chip", tt.Texts())
	}
}

func TestSendDeliversImageAttachment(t *testing.T) {
	data, err := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "one.png")
	if err := os.WriteFile(path, data, 0o600); err != nil {
		t.Fatal(err)
	}
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	pane.attachPaths([]string{path})
	if !pane.sendText("look") {
		t.Fatal("sendText returned false")
	}
	prompt := promptCommand(t, core.last(t))
	if prompt.Images == nil || len(*prompt.Images) != 1 {
		t.Fatalf("images = %+v", prompt.Images)
	}
	image := (*prompt.Images)[0]
	if image.Type != protocol.PromptImageTypeImage || image.MimeType != "image/png" || image.Data == "" {
		t.Fatalf("image = %+v", image)
	}
	pane.mu.Lock()
	remaining := len(pane.images)
	pane.mu.Unlock()
	if remaining != 0 {
		t.Fatalf("images after send = %d", remaining)
	}
}

func TestRemovingImageRenumbersInlineReference(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	pane.mu.Lock()
	pane.images = []promptImage{{data: "one"}, {data: "two"}}
	pane.prompt = "#1 #2 看看"
	pane.mu.Unlock()
	pane.removeImage(0)
	pane.mu.Lock()
	prompt := pane.prompt
	images := len(pane.images)
	pane.mu.Unlock()
	if prompt != "#1 看看" || images != 1 {
		t.Fatalf("prompt=%q images=%d", prompt, images)
	}
}
