package client

import (
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func TestAuthCommandsUseGeneratedContract(t *testing.T) {
	providers, err := authProvidersCommand("p-1", "ses_1")
	if err != nil {
		t.Fatalf("providers command: %v", err)
	}
	list, err := providers.AsCommandAuthProviders()
	if err != nil || list.Id != "p-1" || list.SessionId != "ses_1" ||
		list.Type != protocol.CommandTypeAuthProviders {
		t.Fatalf("providers = %+v, %v", list, err)
	}

	login, err := authLoginCommand("l-1", "ses_1", "openai-codex")
	if err != nil {
		t.Fatalf("login command: %v", err)
	}
	start, err := login.AsCommandAuthLogin()
	if err != nil || start.ProviderId != "openai-codex" || start.SessionId != "ses_1" ||
		start.Type != protocol.CommandTypeAuthLogin {
		t.Fatalf("login = %+v, %v", start, err)
	}

	accounts, err := authAccountsCommand("a-1", "ses_1", "openai-codex")
	if err != nil {
		t.Fatalf("accounts command: %v", err)
	}
	rows, err := accounts.AsCommandAuthAccounts()
	if err != nil || rows.ProviderId != "openai-codex" || rows.Type != protocol.CommandTypeAuthAccounts {
		t.Fatalf("accounts = %+v, %v", rows, err)
	}

	logout, err := authLogoutCommand("o-1", "ses_1", "openai-codex", 7)
	if err != nil {
		t.Fatalf("logout command: %v", err)
	}
	remove, err := logout.AsCommandAuthLogout()
	if err != nil || remove.ProviderId != "openai-codex" || remove.CredentialId != 7 ||
		remove.Type != protocol.CommandTypeAuthLogout {
		t.Fatalf("logout = %+v, %v", remove, err)
	}
}

func TestAuthProvidersResultParsesProviders(t *testing.T) {
	raw := map[string]interface{}{
		"providers": []interface{}{
			map[string]interface{}{
				"id": "openai-codex", "name": "OpenAI Codex",
				"available": true, "authenticated": true,
			},
			map[string]interface{}{
				"id": "anthropic", "name": "Anthropic",
				"available": false, "authenticated": false,
			},
		},
	}
	providers, err := authProvidersFromResult(&raw)
	if err != nil {
		t.Fatalf("parse providers: %v", err)
	}
	if len(providers) != 2 {
		t.Fatalf("providers = %+v", providers)
	}
	if providers[0].Id != "openai-codex" || !providers[0].Available || !providers[0].Authenticated {
		t.Fatalf("first provider = %+v", providers[0])
	}
	if providers[1].Id != "anthropic" || providers[1].Available {
		t.Fatalf("second provider = %+v", providers[1])
	}

	empty, err := authProvidersFromResult(nil)
	if err != nil || len(empty) != 0 {
		t.Fatalf("nil result = %+v, %v", empty, err)
	}
	missing, err := authProvidersFromResult(&map[string]interface{}{})
	if err != nil || len(missing) != 0 {
		t.Fatalf("missing providers = %+v, %v", missing, err)
	}
}

func TestAuthAccountsResultParsesAccounts(t *testing.T) {
	raw := map[string]interface{}{
		"accounts": []interface{}{
			map[string]interface{}{
				"credentialId": 7, "provider": "openai-codex", "label": "Work",
				"detail": "team@example.com", "type": "oauth", "active": true,
			},
			map[string]interface{}{
				"credentialId": 9, "provider": "openai-codex", "label": "Personal",
				"detail": "me@example.com", "type": "api_key", "active": false,
			},
		},
	}
	accounts, err := authAccountsFromResult(&raw)
	if err != nil {
		t.Fatalf("parse accounts: %v", err)
	}
	if len(accounts) != 2 {
		t.Fatalf("accounts = %+v", accounts)
	}
	first := accounts[0]
	if first.CredentialId != 7 || first.Label != "Work" || !first.Active ||
		first.Type != protocol.AuthAccountTypeOauth || first.Detail != "team@example.com" {
		t.Fatalf("first account = %+v", first)
	}
	if accounts[1].Type != protocol.AuthAccountTypeApiKey || accounts[1].Active {
		t.Fatalf("second account = %+v", accounts[1])
	}

	empty, err := authAccountsFromResult(&map[string]interface{}{"accounts": nil})
	if err != nil || len(empty) != 0 {
		t.Fatalf("nil accounts = %+v, %v", empty, err)
	}
}

func TestAuthCommandErrorKeepsServerMessage(t *testing.T) {
	message := "no OAuth provider configured"
	err := authCommandError("login", protocol.Response{
		Ok:    false,
		Error: &protocol.Error{Code: protocol.ErrorCodeInternal, Message: message},
	})
	if got := err.Error(); got == "" || !strings.Contains(got, message) {
		t.Fatalf("error = %q, want server message", got)
	}
}
