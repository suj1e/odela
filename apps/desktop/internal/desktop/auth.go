package desktop

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// AuthClient is the narrow optional capability the settings page needs. The
// fake and unavailable clients do not implement it, so the page can say that
// accounts are unsupported instead of disabling the whole settings surface.
type AuthClient interface {
	AuthProviders(ctx context.Context) ([]protocol.AuthProvider, error)
	AuthLogin(ctx context.Context, providerID string) error
	AuthAccounts(ctx context.Context, providerID string) ([]protocol.AuthAccount, error)
	AuthLogout(ctx context.Context, providerID string, credentialID int) error
}

type authState struct {
	mu sync.Mutex

	providers []protocol.AuthProvider
	accounts  map[string][]protocol.AuthAccount
	loaded    map[string]bool
	loading   bool
	err       string
	notice    string

	pendingID   string
	pendingName string

	// openURL is the browser hand-off shown in the settings flow.
	openURL string
	// pendingURL is an open_url event waiting for the UI thread.
	pendingURL string
	pendingReq protocol.UiRequest

	seq atomic.Int64
}

type authSnapshot struct {
	providers   []protocol.AuthProvider
	accounts    map[string][]protocol.AuthAccount
	loaded      map[string]bool
	loading     bool
	err         string
	notice      string
	pendingID   string
	pendingName string
	openURL     string
	supported   bool
}

// coreTap used to wrap the client, but chat asserts optional capabilities
// (BTW, goals, model picker, session tree) on its client. The desktop instead
// uses client.EventObserver so those assertions still reach the real client.

func (a *App) authClient() AuthClient {
	if a.core == nil {
		return nil
	}
	auth, _ := a.core.(AuthClient)
	return auth
}

// authSnapshot copies the state read by the settings page. Click handlers
// mutate the same state outside the read lock.
func (a *App) authSnapshot() authSnapshot {
	a.auth.mu.Lock()
	defer a.auth.mu.Unlock()
	snapshot := authSnapshot{
		providers:   append([]protocol.AuthProvider(nil), a.auth.providers...),
		loading:     a.auth.loading,
		err:         a.auth.err,
		notice:      a.auth.notice,
		pendingID:   a.auth.pendingID,
		pendingName: a.auth.pendingName,
		openURL:     a.auth.openURL,
		supported:   a.authClient() != nil,
	}
	snapshot.accounts = make(map[string][]protocol.AuthAccount, len(a.auth.accounts))
	for id, accounts := range a.auth.accounts {
		snapshot.accounts[id] = append([]protocol.AuthAccount(nil), accounts...)
	}
	snapshot.loaded = make(map[string]bool, len(a.auth.loaded))
	for id, loaded := range a.auth.loaded {
		snapshot.loaded[id] = loaded
	}
	return snapshot
}

// ensureAuthLoaded reads providers once when the accounts tab is first shown.
func (a *App) ensureAuthLoaded() {
	a.auth.mu.Lock()
	loaded := len(a.auth.providers) > 0 || a.auth.loading || a.auth.err != ""
	a.auth.mu.Unlock()
	if loaded {
		return
	}
	a.loadAuth(true)
}

// loadAuth reads every provider and the credentials OMP reports for it.
func (a *App) loadAuth(showLoading bool) {
	auth := a.authClient()
	if auth == nil {
		a.auth.mu.Lock()
		a.auth.err = i18n.T("当前 core 不支持账号登录。", "This core does not support account sign-in.")
		a.auth.loading = false
		a.auth.mu.Unlock()
		a.invalidate()
		return
	}
	a.auth.mu.Lock()
	if a.auth.loading {
		a.auth.mu.Unlock()
		return
	}
	a.auth.loading = true
	if showLoading {
		a.auth.err = ""
	}
	a.auth.mu.Unlock()
	a.invalidate()

	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		providers, err := auth.AuthProviders(ctx)
		accounts := make(map[string][]protocol.AuthAccount)
		loaded := make(map[string]bool)
		if err == nil {
			for _, provider := range providers {
				rows, accountsErr := auth.AuthAccounts(ctx, provider.Id)
				if accountsErr != nil && err == nil {
					err = accountsErr
				}
				if accountsErr == nil {
					accounts[provider.Id] = rows
					loaded[provider.Id] = true
				}
			}
		}
		a.setAuthProviders(providers, accounts, loaded, err)
	}()
}

func (a *App) setAuthProviders(providers []protocol.AuthProvider, accounts map[string][]protocol.AuthAccount, loaded map[string]bool, err error) {
	a.auth.mu.Lock()
	a.auth.providers = providers
	a.auth.accounts = accounts
	a.auth.loaded = loaded
	a.auth.loading = false
	if err != nil {
		a.auth.err = i18n.T("读取账号失败：", "Could not read accounts: ") + err.Error()
	} else {
		a.auth.err = ""
	}
	a.auth.mu.Unlock()
	a.invalidate()
}

func (a *App) startAuthLogin(provider protocol.AuthProvider) {
	auth := a.authClient()
	if auth == nil {
		return
	}
	name := authProviderName(provider)
	a.auth.mu.Lock()
	if a.auth.pendingID != "" {
		a.auth.mu.Unlock()
		return
	}
	a.auth.pendingID = provider.Id
	a.auth.pendingName = name
	a.auth.err = ""
	a.auth.notice = ""
	a.auth.openURL = ""
	a.auth.mu.Unlock()
	a.invalidate()

	go func() {
		// OMP answers login only after the browser flow ends.
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
		defer cancel()
		err := auth.AuthLogin(ctx, provider.Id)
		a.auth.mu.Lock()
		a.auth.pendingID = ""
		a.auth.pendingName = ""
		a.auth.openURL = ""
		if err != nil {
			a.auth.err = i18n.T("登录失败：", "Sign-in failed: ") + err.Error()
		} else {
			a.auth.notice = i18n.T("登录完成：", "Signed in: ") + name
		}
		a.auth.mu.Unlock()
		a.invalidate()
		if err == nil {
			// Keep the sign-in failure visible; a successful flow needs fresh
			// credential labels.
			a.loadAuth(false)
		}
	}()
}

func (a *App) startAuthLogout(provider protocol.AuthProvider, account protocol.AuthAccount) {
	auth := a.authClient()
	if auth == nil {
		return
	}
	name := authAccountName(account)
	a.auth.mu.Lock()
	a.auth.err = ""
	a.auth.notice = ""
	a.auth.mu.Unlock()
	a.invalidate()

	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		err := auth.AuthLogout(ctx, provider.Id, account.CredentialId)
		a.auth.mu.Lock()
		if err != nil {
			a.auth.err = i18n.T("退出失败：", "Sign-out failed: ") + err.Error()
		} else {
			a.auth.notice = i18n.T("已退出：", "Signed out: ") + name
		}
		a.auth.mu.Unlock()
		a.invalidate()
		a.loadAuth(true)
	}()
}

// observeCoreEvent records an open_url hand-off. Opening the browser happens
// on the UI thread so it uses the same pane path as chat's tool cards.
func (a *App) observeCoreEvent(ev protocol.Event) {
	kind, err := ev.Discriminator()
	if err != nil || kind != string(protocol.EventTypeUiRequested) {
		return
	}
	requested, err := ev.AsEventUiRequested()
	if err != nil || requested.Request.Method != protocol.UiMethodOpenUrl {
		return
	}
	request := requested.Request
	if request.Url == nil || strings.TrimSpace(*request.Url) == "" {
		return
	}
	a.auth.mu.Lock()
	a.auth.pendingURL = *request.Url
	a.auth.pendingReq = request
	a.auth.mu.Unlock()
	a.invalidate()
}

// applyPendingAuthURL runs from View, on the UI thread.
func (a *App) applyPendingAuthURL() {
	a.auth.mu.Lock()
	url := a.auth.pendingURL
	request := a.auth.pendingReq
	if url == "" {
		a.auth.mu.Unlock()
		return
	}
	a.auth.pendingURL = ""
	a.auth.pendingReq = protocol.UiRequest{}
	a.auth.openURL = url
	a.auth.mu.Unlock()

	if isWebURL(url) {
		a.openBrowserURL(url)
	}
	a.resolveOpenURL(request)
}

// resolveOpenURL acknowledges an open_url request so the card cannot stay
// pending. OMP often treats open_url as fire-and-forget; core still emits
// ui.resolved when it receives the response, which clears the chat card.
func (a *App) resolveOpenURL(request protocol.UiRequest) {
	if a.core == nil || request.Id == "" {
		return
	}
	sessionID := request.SessionId
	if sessionID == "" {
		sessionID = a.session
	}
	id := fmt.Sprintf("auth-open-url-%d", a.auth.seq.Add(1))
	var cmd protocol.Command
	if err := cmd.FromCommandUiResponse(protocol.CommandUiResponse{
		Action:          protocol.UiResponseActionSubmit,
		Id:              id,
		ProtocolVersion: protocol.V1,
		RequestId:       request.Id,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeUiResponse,
	}); err != nil {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := a.core.Send(ctx, cmd); err != nil {
			a.auth.mu.Lock()
			a.auth.err = i18n.T("无法确认登录页面：", "Could not acknowledge the sign-in page: ") + err.Error()
			a.auth.mu.Unlock()
			a.invalidate()
		}
	}()
}

// openBrowserURL reuses the browser pane's existing tab path.
func (a *App) openBrowserURL(url string) {
	if a.browser == nil || a.shell == nil {
		return
	}
	a.shell.SetVisible(a.browser.ID(), true)
	a.shell.Focus(a.browser.ID())
	if opener, ok := a.browser.(interface {
		Open(string) (protocol.BrowserTab, error)
	}); ok {
		_, _ = opener.Open(url)
	}
}

func isWebURL(url string) bool {
	return strings.HasPrefix(url, "https://") || strings.HasPrefix(url, "http://")
}

func authProviderName(provider protocol.AuthProvider) string {
	if strings.TrimSpace(provider.Name) != "" {
		return provider.Name
	}
	return provider.Id
}

func authAccountName(account protocol.AuthAccount) string {
	if strings.TrimSpace(account.Label) != "" {
		return account.Label
	}
	if strings.TrimSpace(account.Detail) != "" {
		return account.Detail
	}
	return account.Provider
}

// authSettings renders the Accounts/Providers section inside the existing
// settings modal. It lists providers, stored credentials, and the browser
// hand-off; secrets never reach this surface.
func (a *App) authSettings(c *ui.Context) {
	t := c.Theme()
	snapshot := a.authSnapshot()
	ui.Scroll(c).Fill().Children(func() {
		ui.Column(c).FillWidth().Padding(26, 18, 26, 24).Gap(12).Children(func() {
			ui.Row(c).FillWidth().Gap(8).AlignItems(ui.Center).Children(func() {
				ui.Text(c, i18n.T("账号与登录", "Accounts & sign-in")).FontSize(16).Bold().Grow(1)
				if snapshot.supported {
					if ui.Button(c, i18n.T("刷新", "Refresh")).FontSize(10).Clicked() {
						a.loadAuth(true)
					}
				}
			})
			ui.Text(c, i18n.T(
				"使用 harness 的 OAuth 登录。凭据由 harness 保存，odela 只显示可移除的账号标签。",
				"Sign in with the harness's OAuth providers. The harness stores credentials; odela only shows removable account labels.",
			)).FontSize(12).TextColor(t.TextMuted)

			if !snapshot.supported {
				ui.Text(c, i18n.T("当前 core 不支持账号登录。", "This core does not support account sign-in.")).
					FontSize(12.5).TextColor(t.Danger)
				return
			}
			if snapshot.err != "" {
				ui.Text(c, snapshot.err).FontSize(12).TextColor(t.Danger)
			}
			if snapshot.notice != "" {
				ui.Text(c, snapshot.notice).FontSize(12).TextColor(t.Success)
			}
			if snapshot.pendingID != "" {
				ui.Text(c, i18n.T("等待 ", "Waiting for ")+snapshot.pendingName+
					i18n.T(" 在浏览器完成登录…", " to finish signing in…")).
					FontSize(12).TextColor(t.TextMuted)
			}
			if snapshot.openURL != "" {
				ui.Column(c).FillWidth().Padding(10, 12).Radius(8).Gap(6).
					Background(t.Surface).Children(func() {
					ui.Text(c, i18n.T("登录页面已在浏览器打开", "Sign-in page opened in the browser")).
						FontSize(12).Bold()
					ui.Text(c, snapshot.openURL).FontSize(10.5).TextColor(t.TextMuted).MaxLines(2)
					if ui.Button(c, i18n.T("再次打开", "Open again")).FontSize(10).Clicked() {
						if isWebURL(snapshot.openURL) {
							a.openBrowserURL(snapshot.openURL)
						}
					}
				})
			}
			if snapshot.loading && len(snapshot.providers) == 0 {
				ui.Text(c, i18n.T("正在读取登录服务…", "Reading sign-in providers…")).
					FontSize(12).TextColor(t.TextMuted)
			}
			if !snapshot.loading && snapshot.err == "" && len(snapshot.providers) == 0 {
				ui.Text(c, i18n.T("没有可登录的提供方。", "No sign-in providers are available.")).
					FontSize(12).TextColor(t.TextMuted)
			}
			for _, provider := range snapshot.providers {
				a.authProviderRow(c, t, snapshot, provider)
			}
		})
	})
}

func (a *App) authProviderRow(c *ui.Context, t *ui.Theme, snapshot authSnapshot, provider protocol.AuthProvider) {
	name := authProviderName(provider)
	ui.Column(c).FillWidth().Padding(10, 12).Radius(8).Gap(6).
		Background(t.Surface).Border(1, t.Border).Children(func() {
		ui.Row(c).FillWidth().Gap(8).AlignItems(ui.Center).Children(func() {
			ui.Column(c).Grow(1).Children(func() {
				ui.Text(c, name).FontSize(13).Bold()
				ui.Text(c, provider.Id).FontSize(10.5).TextColor(t.TextMuted)
			})
			status, color := i18n.T("未登录", "Not signed in"), t.TextMuted
			switch {
			case !provider.Available:
				status, color = i18n.T("不可用", "Unavailable"), t.Danger
			case provider.Authenticated:
				status, color = i18n.T("已登录", "Signed in"), t.Success
			}
			ui.Text(c, status).FontSize(10.5).TextColor(color)
			if provider.Available && snapshot.pendingID == "" {
				if ui.Button(c, i18n.T("登录 ", "Sign in ")+name).FontSize(10.5).Clicked() {
					a.startAuthLogin(provider)
				}
			}
		})
		if !provider.Available {
			return
		}
		accounts := snapshot.accounts[provider.Id]
		if len(accounts) == 0 {
			if snapshot.loaded[provider.Id] {
				ui.Text(c, i18n.T("没有可退出的凭据。", "No removable credentials.")).
					FontSize(10.5).TextColor(t.TextMuted)
			}
			return
		}
		ui.Text(c, i18n.T("已保存的凭据", "Stored credentials")).FontSize(10.5).TextColor(t.TextMuted)
		for _, account := range accounts {
			account := account
			accountName := authAccountName(account)
			ui.Row(c).FillWidth().Gap(8).AlignItems(ui.Center).Children(func() {
				ui.Column(c).Grow(1).Children(func() {
					label := accountName
					if account.Active {
						label += i18n.T(" · 当前", " · current")
					}
					ui.Text(c, label).FontSize(11.5)
					detail := strings.TrimSpace(account.Detail)
					if detail == "" {
						detail = string(account.Type)
					}
					ui.Text(c, detail).FontSize(10).TextColor(t.TextMuted)
				})
				if ui.Button(c, i18n.T("退出 ", "Sign out ")+accountName).FontSize(10).Clicked() {
					a.startAuthLogout(provider, account)
				}
			})
		}
	})
}
