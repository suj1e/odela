package desktop

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/onboarding"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/settings"
)

func TestFakeCoreOption(t *testing.T) {
	app, err := New(Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		FakeCore:       true,
		Root:           t.TempDir(),
		Connect: func(context.Context) (client.CoreClient, error) {
			return nil, errors.New("core down")
		},
		DisableControl: true,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	if _, ok := app.Client().(*client.FakeClient); !ok {
		t.Fatalf("client = %T, want fake", app.Client())
	}
	if app.Note() == "" || !strings.Contains(app.Note(), "fake") {
		t.Fatalf("note = %q", app.Note())
	}
	if app.Shell().SessionID != client.FakeSessionID {
		t.Fatalf("session = %q", app.Shell().SessionID)
	}
}

func TestRealClientSessionBootstrap(t *testing.T) {
	core := &fakeCore{state: client.StateConnected}
	app, err := New(Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		Root:           t.TempDir(),
		Connect: func(context.Context) (client.CoreClient, error) {
			return core, nil
		},
		DisableControl: true,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	if app.Shell().SessionID != "opened-session" {
		t.Fatalf("session = %q", app.Shell().SessionID)
	}
	if core.attached != "opened-session" {
		t.Fatalf("attached = %q", core.attached)
	}
	if !strings.Contains(app.Note(), "opened-session") {
		t.Fatalf("note = %q", app.Note())
	}
}

func TestCloseClosesServerClientAndPanes(t *testing.T) {
	core := &fakeCore{state: client.StateConnected}
	b := &fakeBrowser{}
	term := &fakeTerminal{}
	app, err := New(Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		Root:           t.TempDir(),
		SessionID:      "session-1",
		Connect: func(context.Context) (client.CoreClient, error) {
			return core, nil
		},
		Browser:        b,
		Files:          &fakeFiles{},
		Terminal:       term,
		DisableControl: true,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	if err := app.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
	if core.closed != 1 || b.closed != 1 || term.closed != 1 {
		t.Fatalf("closed counts core=%d browser=%d terminal=%d", core.closed, b.closed, term.closed)
	}
	if err := app.Close(); err != nil {
		t.Fatalf("second Close: %v", err)
	}
	if core.closed != 1 || b.closed != 1 || term.closed != 1 {
		t.Fatalf("Close not idempotent: core=%d browser=%d terminal=%d", core.closed, b.closed, term.closed)
	}
}

func TestSettingsDefaultsAndOverlay(t *testing.T) {
	store := settings.NewStore(filepath.Join(t.TempDir(), "settings.json"))
	app, err := New(Options{
		SkipOnboarding: true,
		SettingsStore:  store,
		Root:           t.TempDir(),
		Connect: func(context.Context) (client.CoreClient, error) {
			return nil, errors.New("core down")
		},
		DisableControl: true,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	if got := app.Settings().General.Language; got != settings.LanguageZH {
		t.Fatalf("language = %q", got)
	}
	tt := ui.NewTester(app.View, 1000, 700)
	if !tt.HasText("Panel") {
		t.Fatalf("texts %q missing shell", tt.Texts())
	}
	if err := tt.Click("设置"); err != nil {
		t.Fatalf("click settings: %v", err)
	}
	tt.Frame()
	if !tt.HasText("常规") {
		t.Fatalf("texts %q missing settings view", tt.Texts())
	}
	if err := tt.Click("返回"); err != nil {
		t.Fatalf("click back: %v", err)
	}
	tt.Frame()
	if !tt.HasText("Panel") {
		t.Fatalf("texts %q missing shell after back", tt.Texts())
	}
}

func TestLanguageSwitchTranslatesShellSettings(t *testing.T) {
	i18n.SetLanguage(i18n.ZH)
	t.Cleanup(func() { i18n.SetLanguage(i18n.ZH) })
	store := settings.NewStore(filepath.Join(t.TempDir(), "settings.json"))
	app, err := New(Options{
		SkipOnboarding: true,
		SettingsStore:  store,
		Root:           t.TempDir(),
		Connect: func(context.Context) (client.CoreClient, error) {
			return nil, errors.New("core down")
		},
		DisableControl: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	defer app.Close()
	tt := ui.NewTester(app.View, 1000, 700)
	if err := tt.Click("设置"); err != nil {
		t.Fatal(err)
	}
	tt.Frame()
	if err := tt.Click("English"); err != nil {
		t.Fatalf("click English: %v", err)
	}
	tt.Frame()
	for _, want := range []string{"Settings", "General", "Appearance", "Alerts", "This machine", "Updates"} {
		if !tt.HasText(want) {
			t.Fatalf("English UI missing %q in %q", want, tt.Texts())
		}
	}
	if tt.HasText("常规") || tt.HasText("外观") {
		t.Fatalf("Chinese labels survived language switch: %q", tt.Texts())
	}
}

func TestOnboardingBeforeShell(t *testing.T) {
	store := onboarding.NewStore(filepath.Join(t.TempDir(), "onboarding.json"))
	app, err := New(Options{
		SkipSettings:    true,
		OnboardingStore: store,
		Root:            t.TempDir(),
		Connect: func(context.Context) (client.CoreClient, error) {
			return nil, errors.New("core down")
		},
		DisableControl: true,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	tt := ui.NewTester(app.View, 1000, 700)
	if !tt.HasText("欢迎使用 odela") {
		t.Fatalf("texts %q missing onboarding", tt.Texts())
	}
	if err := tt.Click("跳过引导"); err != nil {
		t.Fatalf("click skip: %v", err)
	}
	tt.Frame()
	if !tt.HasText("Panel") {
		t.Fatalf("texts %q missing shell after onboarding", tt.Texts())
	}
	show, err := store.ShouldShow()
	if err != nil || show {
		t.Fatalf("ShouldShow = %v, %v", show, err)
	}
}

func TestSessionOpenFailureKeepsCoreWithoutSession(t *testing.T) {
	core := &fakeCore{state: client.StateConnected, openErr: errors.New("no harness")}
	app, err := New(Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		Root:           t.TempDir(),
		Connect: func(context.Context) (client.CoreClient, error) {
			return core, nil
		},
		DisableControl: true,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	if app.Client() != core {
		t.Fatalf("client = %T, want the connected core", app.Client())
	}
	if !strings.Contains(app.Note(), "打开会话失败") {
		t.Fatalf("note = %q", app.Note())
	}
	if app.Shell().SessionID != "" {
		t.Fatalf("session = %q", app.Shell().SessionID)
	}
}

func TestCoreLaunchRetry(t *testing.T) {
	core := &fakeCore{state: client.StateConnected}
	launched := false
	attempts := 0
	app, err := New(Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		Root:           t.TempDir(),
		Connect: func(context.Context) (client.CoreClient, error) {
			attempts++
			if attempts < 2 {
				return nil, errors.New("socket absent")
			}
			return core, nil
		},
		Launcher: LaunchFunc(func(context.Context) error {
			launched = true
			return nil
		}),
		LaunchWait:     500 * time.Millisecond,
		DisableControl: true,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	if !launched {
		t.Fatal("launcher was not called")
	}
	if attempts < 2 {
		t.Fatalf("connect attempts = %d, want retry", attempts)
	}
	if app.Client() != core {
		t.Fatalf("client = %T, want connected core", app.Client())
	}
	if strings.Contains(app.Note(), "fake") {
		t.Fatalf("note = %q", app.Note())
	}
}

func TestCoreUnavailableDoesNotUseFake(t *testing.T) {
	app, err := New(Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		Root:           t.TempDir(),
		Connect: func(context.Context) (client.CoreClient, error) {
			return nil, errors.New("socket absent")
		},
		Launcher: LaunchFunc(func(context.Context) error {
			return errors.New("cored missing")
		}),
		DisableControl: true,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	if _, ok := app.Client().(*client.FakeClient); ok {
		t.Fatal("fake client used when core is unavailable")
	}
	if !strings.Contains(app.Note(), "core 不可达") {
		t.Fatalf("note = %q", app.Note())
	}
	tt := ui.NewTester(app.View, 1000, 700)
	if tt.HasText("fake 客户端") {
		t.Fatalf("fake transcript shown: %q", tt.Texts())
	}
	if !tt.HasText("等待 core 连接") {
		t.Fatalf("texts %q missing waiting state", tt.Texts())
	}
}

func testSnapshot(text string, seq int) protocol.SessionSnapshot {
	turn := "turn-1"
	return protocol.SessionSnapshot{
		Seq: seq,
		Session: protocol.Session{
			Id: "session-1",
		},
		Messages: []protocol.Message{{
			Id:        "msg-1",
			SessionId: "session-1",
			Role:      protocol.MessageRoleAssistant,
			TurnId:    &turn,
			CreatedAt: time.Unix(1, 0),
			Parts: []protocol.MessagePart{{
				Id:   "part-1",
				Text: new(text),
				Type: protocol.MessagePartTypeText,
			}},
		}},
	}
}

func TestInitialSnapshotSeedsChatWithoutEvents(t *testing.T) {
	core := &fakeCore{state: client.StateConnected, openSnapshot: testSnapshot("恢复的初始对话", 3)}
	app, err := New(Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		Root:           t.TempDir(),
		Connect: func(context.Context) (client.CoreClient, error) {
			return core, nil
		},
		DisableControl: true,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	tt := ui.NewTester(app.View, 1000, 700)
	if !tt.HasText("恢复的初始对话") {
		t.Fatalf("texts %q missing snapshot transcript", tt.Texts())
	}
}

func TestSnapshotAndReconnectSeedChat(t *testing.T) {
	core := &fakeCore{
		state:         client.StateConnected,
		snapshot:      testSnapshot("重连后的对话", 7),
		snapshotFails: 1,
	}
	app, err := New(Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		Root:           t.TempDir(),
		SessionID:      "session-1",
		Connect: func(context.Context) (client.CoreClient, error) {
			return core, nil
		},
		DisableControl: true,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	ctx := context.Background()
	if err := app.refreshTranscript(ctx); err == nil {
		t.Fatal("first snapshot unexpectedly succeeded")
	}
	tt := ui.NewTester(app.View, 1000, 700)
	if tt.HasText("重连后的对话") {
		t.Fatalf("snapshot appeared before reconnect: %q", tt.Texts())
	}
	if err := app.reconnectAndRefresh(ctx); err != nil {
		t.Fatalf("reconnectAndRefresh: %v", err)
	}
	if core.reconnects != 1 {
		t.Fatalf("reconnects = %d, want 1", core.reconnects)
	}
	tt.Frame()
	if !tt.HasText("重连后的对话") {
		t.Fatalf("texts %q missing reconnected transcript", tt.Texts())
	}
}

func TestSnapshotDoesNotDuplicate(t *testing.T) {
	core := &fakeCore{state: client.StateConnected, snapshot: testSnapshot("同一条对话", 5)}
	app, err := New(Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		Root:           t.TempDir(),
		SessionID:      "session-1",
		Connect: func(context.Context) (client.CoreClient, error) {
			return core, nil
		},
		DisableControl: true,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	ctx := context.Background()
	if err := app.refreshTranscript(ctx); err != nil {
		t.Fatal(err)
	}
	if err := app.refreshTranscript(ctx); err != nil {
		t.Fatal(err)
	}
	tt := ui.NewTester(app.View, 1000, 700)
	count := 0
	for _, text := range tt.Texts() {
		if strings.Contains(text, "同一条对话") {
			count++
		}
	}
	if count != 1 {
		t.Fatalf("snapshot text count = %d, want 1 (texts %q)", count, tt.Texts())
	}
}
