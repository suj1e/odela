package chat

import (
	"context"
	"encoding/base64"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

type predictClient struct {
	captureClient
	suffix string
}

func (c *predictClient) PredictWord(context.Context, string, int) (string, error) {
	return c.suffix, nil
}

func TestSlashMenuInsertsCommand(t *testing.T) {
	pane := New(&captureClient{}, "session-1")
	defer pane.Close()
	pane.prompt = "/"
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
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
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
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
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
	tt.Frame()
	openMore(t, tt)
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
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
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
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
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
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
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

func TestPiPermissionOptionsUseNativeModes(t *testing.T) {
	options := approvalModeOptions("pi")
	if len(options) != 3 {
		t.Fatalf("Pi options = %+v, want 3", options)
	}
	for _, option := range options {
		if option.value == "always-ask-cached" {
			t.Fatal("Pi must not offer cached approvals it cannot honor")
		}
	}
	if got := approvalModeLabel("pi", "always-ask-cached"); got != i18n.L("每次询问") {
		t.Fatalf("cached Pi label = %q", got)
	}
}

func TestPiPermissionPickerSendsChoice(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	pane.SetMeta(Meta{Harness: "pi", ApprovalMode: "always-ask"})
	tt := ui.NewTester(paneHeaderView(pane), 1200, 800)
	tt.Frame()
	if !tt.HasText("每次询问") {
		t.Fatalf("permission label missing: %v", tt.Texts())
	}
	if err := tt.Click("Permission mode"); err != nil {
		t.Fatalf("open permission popover: %v", err)
	}
	if tt.HasText("每次询问 + 记住") {
		t.Fatalf("Pi popover offers cached approvals: %v", tt.Texts())
	}
	if err := tt.Click("完全访问"); err != nil {
		t.Fatalf("choose full access: %v", err)
	}
	value, err := core.last(t).AsCommandSessionApproval()
	if err != nil {
		t.Fatal(err)
	}
	if value.Mode != "yolo" {
		t.Fatalf("approval mode = %q, want yolo", value.Mode)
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
	tt := ui.NewTester(paneHeaderView(pane), 800, 600)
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

func TestPredictionGhostTextIsAcceptedInline(t *testing.T) {
	core := &predictClient{suffix: "debar"}
	pane := New(core, "session-1")
	defer pane.Close()
	tt := ui.NewTester(paneHeaderView(pane), 800, 600)
	tt.Frame()
	if err := tt.Click("Message"); err != nil {
		t.Fatalf("focus composer: %v", err)
	}
	tt.Type("fix the si")
	tt.Frame()
	deadline := time.Now().Add(3 * time.Second)
	ghost := func() string {
		pane.mu.Lock()
		defer pane.mu.Unlock()
		return pane.composerGhost
	}
	for ghost() == "" && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
		tt.Frame()
	}
	if got := ghost(); got != "debar" {
		t.Fatalf("ghost = %q, want debar", got)
	}
	tt.Key(0, ui.KeyTab)
	tt.Frame()
	if got := pane.prompt; got != "fix the sidebar" {
		t.Fatalf("prompt after Tab = %q", got)
	}
	if got := pane.composerState.Buffer.String(); got != "fix the sidebar" {
		t.Fatalf("buffer after Tab = %q", got)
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
	tt := ui.NewTester(paneHeaderView(pane), 800, 600)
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
	tt := ui.NewTester(paneHeaderView(pane), 800, 600)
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

func TestWelcomeIdentityIsOdela(t *testing.T) {
	for _, harness := range []string{"omp", "pi"} {
		pane := New(quietClient{}, "session-1")
		pane.mu.Lock()
		pane.commands = []protocol.SlashCommand{{Name: "compact", Source: "builtin"}}
		pane.mu.Unlock()
		pane.SetMeta(Meta{Harness: harness})
		tt := ui.NewTester(paneHeaderView(pane), 800, 600)
		if !tt.HasText("odela") {
			t.Fatalf("%s welcome texts %q missing odela", harness, tt.Texts())
		}
		for _, banned := range []string{"OMP", "Pi", "AI CODING AGENT", "minimal coding agent"} {
			if tt.HasText(banned) {
				t.Fatalf("%s welcome leaks harness brand %q: %q", harness, banned, tt.Texts())
			}
		}
		pane.Close()
	}
}

func TestComposerAcceptsDroppedFiles(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	tt := ui.NewTester(paneHeaderView(pane), 800, 600)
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
	tt := ui.NewTester(paneHeaderView(pane), 800, 600)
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
