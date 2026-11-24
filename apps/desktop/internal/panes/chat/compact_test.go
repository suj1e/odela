package chat

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

type compactTestClient struct {
	captureClient

	cMu   sync.Mutex
	calls []string
	fn    func(context.Context, string) error
}

func (c *compactTestClient) SessionCompact(ctx context.Context, instructions string) error {
	c.cMu.Lock()
	c.calls = append(c.calls, instructions)
	fn := c.fn
	c.cMu.Unlock()
	if fn != nil {
		return fn(ctx, instructions)
	}
	return nil
}

func (c *compactTestClient) callCount() int {
	c.cMu.Lock()
	defer c.cMu.Unlock()
	return len(c.calls)
}

func (c *compactTestClient) lastCall(t *testing.T) string {
	t.Helper()
	c.cMu.Lock()
	defer c.cMu.Unlock()
	if len(c.calls) == 0 {
		t.Fatal("no compact call captured")
	}
	return c.calls[len(c.calls)-1]
}

func waitCompact(t *testing.T, what string, fn func() bool) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		if fn() {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", what)
}

func (p *Pane) compactState() (busy, done bool, errText string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.compactBusy, p.compactDone, p.compactErr
}

func TestCompactNeedsConfirmationAndSendsNoPrompt(t *testing.T) {
	core := &compactTestClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
	tt.Frame()
	openMore(t, tt)

	if err := tt.Click("压缩"); err != nil {
		t.Fatalf("open compact control: %v", err)
	}
	tt.Frame()
	if core.callCount() != 0 {
		t.Fatalf("opening compact sent %d calls, want 0", core.callCount())
	}
	if !tt.HasText("压缩上下文") || !tt.HasText("开始压缩") {
		t.Fatalf("texts %q missing compact popover", tt.Texts())
	}
	for _, existing := range []string{"目标", "回顾"} {
		if !tt.HasText(existing) {
			t.Fatalf("compact crowded out %q: %q", existing, tt.Texts())
		}
	}

	if err := tt.Click("开始压缩"); err != nil {
		t.Fatalf("confirm compact: %v", err)
	}
	waitCompact(t, "compact call", func() bool { return core.callCount() == 1 })
	if got := core.lastCall(t); got != "" {
		t.Fatalf("instructions = %q, want empty", got)
	}
	if got := core.count(); got != 0 {
		t.Fatalf("compact sent %d prompt commands, want 0", got)
	}
	waitCompact(t, "compact success", func() bool {
		busy, done, errText := pane.compactState()
		return !busy && done && errText == ""
	})
	tt.Frame()
	if !tt.HasText("已压缩") {
		t.Fatalf("texts %q missing success state", tt.Texts())
	}
}

func TestCompactSendsCustomInstructions(t *testing.T) {
	core := &compactTestClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
	tt.Frame()
	openMore(t, tt)

	if err := tt.Click("压缩"); err != nil {
		t.Fatalf("open compact control: %v", err)
	}
	tt.Frame()
	field, ok := tt.AccessByRole(ui.RoleTextField, "压缩说明")
	if !ok {
		t.Fatalf("texts %q have no compact instructions field", tt.Texts())
	}
	tt.ClickAt(field.Bounds.X+field.Bounds.W/2, field.Bounds.Y+field.Bounds.H/2)
	tt.Type("Keep the API decisions")
	tt.Frame()
	if err := tt.Click("开始压缩"); err != nil {
		t.Fatalf("confirm compact: %v", err)
	}

	waitCompact(t, "compact call", func() bool { return core.callCount() == 1 })
	if got := core.lastCall(t); got != "Keep the API decisions" {
		t.Fatalf("instructions = %q", got)
	}
	if got := core.count(); got != 0 {
		t.Fatalf("compact sent %d prompt commands, want 0", got)
	}
}

func TestCompactRunningAndErrorState(t *testing.T) {
	release := make(chan error, 1)
	started := make(chan struct{}, 1)
	core := &compactTestClient{fn: func(context.Context, string) error {
		started <- struct{}{}
		return <-release
	}}
	pane := New(core, "session-1")
	defer pane.Close()
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
	tt.Frame()
	openMore(t, tt)

	if err := tt.Click("压缩"); err != nil {
		t.Fatalf("open compact control: %v", err)
	}
	tt.Frame()
	if err := tt.Click("开始压缩"); err != nil {
		t.Fatalf("confirm compact: %v", err)
	}
	<-started
	waitCompact(t, "running state", func() bool {
		busy, _, _ := pane.compactState()
		return busy
	})
	tt.Frame()
	if pane.compactOpen {
		_ = tt.Click("开始压缩")
		tt.Frame()
		if core.callCount() != 1 {
			t.Fatalf("disabled compact ran again: calls = %d", core.callCount())
		}
	}
	release <- context.DeadlineExceeded
	waitCompact(t, "error state", func() bool {
		busy, _, errText := pane.compactState()
		return !busy && errText != ""
	})
	tt.Frame()
	if !tt.HasText("压缩失败") {
		t.Fatalf("texts %q missing error state", tt.Texts())
	}
	if !tt.HasText("deadline exceeded") {
		t.Fatalf("texts %q missing error detail", tt.Texts())
	}
}

func TestCompactFallsBackToGeneratedCommand(t *testing.T) {
	core := &captureClient{}
	pane := New(core, "session-1")
	defer pane.Close()
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
	tt.Frame()
	openMore(t, tt)

	if err := tt.Click("压缩"); err != nil {
		t.Fatalf("open compact control: %v", err)
	}
	tt.Frame()
	field, ok := tt.AccessByRole(ui.RoleTextField, "压缩说明")
	if !ok {
		t.Fatalf("texts %q have no compact instructions field", tt.Texts())
	}
	tt.ClickAt(field.Bounds.X+field.Bounds.W/2, field.Bounds.Y+field.Bounds.H/2)
	tt.Type("Keep the open tasks")
	tt.Frame()
	if err := tt.Click("开始压缩"); err != nil {
		t.Fatalf("confirm compact: %v", err)
	}

	waitCompact(t, "compact command", func() bool { return core.count() == 1 })
	cmd := core.last(t)
	if prompt, err := cmd.AsCommandPrompt(); err == nil && prompt.Type == protocol.CommandTypePrompt {
		t.Fatal("compact fell back to a transcript prompt")
	}
	value, err := cmd.AsCommandSessionCompact()
	if err != nil {
		t.Fatalf("not a compact command: %v", err)
	}
	if value.SessionId != "session-1" || value.CustomInstructions == nil ||
		*value.CustomInstructions != "Keep the open tasks" {
		t.Fatalf("compact command = %+v", value)
	}
	waitCompact(t, "compact success", func() bool {
		busy, done, _ := pane.compactState()
		return !busy && done
	})
}

func TestCompactHiddenWhenHarnessLacksCompaction(t *testing.T) {
	pane := New(quietClient{}, "session-1")
	defer pane.Close()
	pane.mu.Lock()
	pane.capabilities = &protocol.HarnessCapabilities{Compaction: false}
	pane.mu.Unlock()
	tt := ui.NewTester(paneHeaderView(pane), 900, 700)
	tt.Frame()
	if tt.HasText("压缩") {
		t.Fatalf("texts %q show compact without the capability", tt.Texts())
	}
}
