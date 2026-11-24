package desktop

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func newAuthApp(t *testing.T, core *fakeCore) (*App, *fakeBrowser) {
	t.Helper()
	browser := &fakeBrowser{}
	app, err := New(Options{
		SkipOnboarding: true,
		SkipSettings:   true,
		SessionID:      "session-1",
		Root:           t.TempDir(),
		Connect: func(context.Context) (client.CoreClient, error) {
			return core, nil
		},
		Browser:        browser,
		DisableControl: true,
	})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	t.Cleanup(func() { _ = app.Close() })
	return app, browser
}

func openAccounts(t *testing.T, app *App) *ui.Tester {
	t.Helper()
	tt := ui.NewTester(app.View, 1000, 700)
	if err := tt.Click("设置"); err != nil {
		t.Fatalf("click settings: %v", err)
	}
	tt.Frame()
	if err := tt.Click("账号"); err != nil {
		t.Fatalf("click accounts: %v", err)
	}
	tt.Frame()
	return tt
}

func waitForText(t *testing.T, tt *ui.Tester, want string) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for {
		tt.Frame()
		if tt.HasText(want) {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("text %q did not appear in %q", want, tt.Texts())
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func TestSettingsAccountsListLoginAndLogout(t *testing.T) {
	core := &fakeCore{
		state: client.StateConnected,
		authProviders: []protocol.AuthProvider{
			{Id: "openai-codex", Name: "OpenAI Codex", Available: true, Authenticated: true},
			{Id: "anthropic", Name: "Anthropic", Available: true},
		},
		authAccounts: map[string][]protocol.AuthAccount{
			"openai-codex": {
				{CredentialId: 7, Provider: "openai-codex", Label: "Work", Detail: "team@example.com",
					Type: protocol.AuthAccountTypeOauth, Active: true},
				{CredentialId: 9, Provider: "openai-codex", Label: "Personal", Detail: "me@example.com",
					Type: protocol.AuthAccountTypeApiKey},
			},
		},
		authLogins:      make(chan string, 2),
		authLogoutCalls: make(chan authLogoutCall, 2),
	}
	app, _ := newAuthApp(t, core)
	tt := openAccounts(t, app)

	waitForText(t, tt, "OpenAI Codex")
	for _, want := range []string{"已登录", "未登录", "Work", "team@example.com", "Personal"} {
		if !tt.HasText(want) {
			t.Fatalf("accounts section missing %q in %q", want, tt.Texts())
		}
	}
	if tt.HasText("credentialId") || tt.HasText("secret") {
		t.Fatalf("accounts section exposes secret-shaped text: %q", tt.Texts())
	}

	if err := tt.Click("退出 Work"); err != nil {
		t.Fatalf("click sign out: %v", err)
	}
	waitForText(t, tt, "已退出：Work")
	select {
	case call := <-core.authLogoutCalls:
		_ = call
	case <-time.After(2 * time.Second):
		t.Fatal("auth logout was not called")
	}
	waitForText(t, tt, "没有可退出的凭据")

	if err := tt.Click("登录 Anthropic"); err != nil {
		t.Fatalf("click sign in: %v", err)
	}
	waitForText(t, tt, "登录完成：Anthropic")
	select {
	case provider := <-core.authLogins:
		if provider != "anthropic" {
			t.Fatalf("login provider = %q", provider)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("auth login was not called")
	}
}

func TestSettingsAccountsUnsupportedCore(t *testing.T) {
	core := &fakeCore{state: client.StateConnected}
	app, _ := newAuthApp(t, core)
	// The fake core implements AuthClient; disable it on the app to model a
	// core whose auth capability is absent.
	app.core.(*fakeCore).authErr = nil
	app.core = &noAuthCore{CoreClient: core}
	tt := openAccounts(t, app)
	waitForText(t, tt, "不支持账号登录")
}

func TestSettingsAccountsReadError(t *testing.T) {
	core := &fakeCore{
		state:   client.StateConnected,
		authErr: errors.New("omp auth unavailable"),
	}
	app, _ := newAuthApp(t, core)
	tt := openAccounts(t, app)
	waitForText(t, tt, "读取账号失败")
	if !tt.HasText("omp auth unavailable") {
		t.Fatalf("read error detail missing in %q", tt.Texts())
	}
}

func TestSettingsAccountsLoginError(t *testing.T) {
	core := &fakeCore{
		state: client.StateConnected,
		authProviders: []protocol.AuthProvider{
			{Id: "openai-codex", Name: "OpenAI Codex", Available: true},
		},
		authLoginErr: errors.New("browser flow failed"),
	}
	app, _ := newAuthApp(t, core)
	tt := openAccounts(t, app)
	waitForText(t, tt, "OpenAI Codex")
	if err := tt.Click("登录 OpenAI Codex"); err != nil {
		t.Fatalf("click sign in: %v", err)
	}
	waitForText(t, tt, "登录失败")
	if !tt.HasText("browser flow failed") {
		t.Fatalf("login error detail missing in %q", tt.Texts())
	}
}

func TestAuthLoginOpenURLOpensBrowserAndResolves(t *testing.T) {
	const loginURL = "https://example.test/oauth/authorize?state=abc"
	events := make(chan protocol.Event, 4)
	sent := make(chan protocol.Command, 8)
	release := make(chan struct{})
	core := &fakeCore{
		state:  client.StateConnected,
		events: events,
		sent:   sent,
		authProviders: []protocol.AuthProvider{
			{Id: "openai-codex", Name: "OpenAI Codex", Available: true},
		},
		authAccounts: map[string][]protocol.AuthAccount{},
	}
	core.authLoginFn = func(f *fakeCore, providerID string) error {
		url := loginURL
		var ev protocol.Event
		if err := ev.FromEventUiRequested(protocol.EventUiRequested{
			ProtocolVersion: protocol.V1,
			SessionId:       "session-1",
			Type:            protocol.EventTypeUiRequested,
			Request: protocol.UiRequest{
				Id:        "ui-open-1",
				SessionId: "session-1",
				Method:    protocol.UiMethodOpenUrl,
				Title:     "Sign in to OpenAI Codex",
				Url:       &url,
				CreatedAt: time.Now().UTC(),
			},
		}); err != nil {
			return err
		}
		f.emitEvent(ev)
		<-release
		return nil
	}
	app, browser := newAuthApp(t, core)
	tt := openAccounts(t, app)
	waitForText(t, tt, "OpenAI Codex")
	if err := tt.Click("登录 OpenAI Codex"); err != nil {
		t.Fatalf("click sign in: %v", err)
	}

	waitForText(t, tt, "登录页面已在浏览器打开")
	if !tt.HasText(loginURL) {
		t.Fatalf("login URL missing from settings in %q", tt.Texts())
	}
	if browser.openURL != loginURL {
		t.Fatalf("browser URL = %q, want %q", browser.openURL, loginURL)
	}

	var response protocol.CommandUiResponse
	deadline := time.After(2 * time.Second)
	for {
		select {
		case cmd := <-sent:
			value, err := cmd.AsCommandUiResponse()
			if err != nil {
				continue
			}
			response = value
		case <-deadline:
			t.Fatal("open_url response was not sent")
		}
		break
	}
	if response.RequestId != "ui-open-1" || response.SessionId != "session-1" ||
		response.Action != protocol.UiResponseActionSubmit {
		t.Fatalf("ui response = %+v", response)
	}

	close(release)
	waitForText(t, tt, "登录完成：OpenAI Codex")
}

// noAuthCore hides the fake core's optional auth methods.
type noAuthCore struct {
	client.CoreClient
}

func (c *noAuthCore) Send(ctx context.Context, cmd protocol.Command) error {
	return c.CoreClient.Send(ctx, cmd)
}

func (c *noAuthCore) Events() <-chan protocol.Event { return c.CoreClient.Events() }

func TestSettingsAccountsKeepsPreferencesSection(t *testing.T) {
	core := &fakeCore{
		state: client.StateConnected,
		authProviders: []protocol.AuthProvider{
			{Id: "openai-codex", Name: "OpenAI Codex", Available: true},
		},
		authAccounts: map[string][]protocol.AuthAccount{},
	}
	app, _ := newAuthApp(t, core)
	tt := openAccounts(t, app)
	waitForText(t, tt, "OpenAI Codex")
	if err := tt.Click("设置"); err != nil {
		t.Fatalf("click preferences tab: %v", err)
	}
	tt.Frame()
	if !tt.HasText("常规") || !tt.HasText("语言") {
		t.Fatalf("preferences section lost in %q", tt.Texts())
	}
	if !strings.Contains(strings.Join(tt.Texts(), "\n"), "账号") {
		t.Fatalf("accounts tab missing in %q", tt.Texts())
	}
}
