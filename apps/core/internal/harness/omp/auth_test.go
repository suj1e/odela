package omp

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

type authProvidersOutcome struct {
	providers []harness.AuthProvider
	err       error
}

type authAccountsOutcome struct {
	accounts []harness.AuthAccount
	err      error
}

func goAuthProviders(process *Process) <-chan authProvidersOutcome {
	done := make(chan authProvidersOutcome, 1)
	go func() {
		providers, err := process.AuthProviders(context.Background())
		done <- authProvidersOutcome{providers: providers, err: err}
	}()
	return done
}

func goAuthAccounts(process *Process, providerID string) <-chan authAccountsOutcome {
	done := make(chan authAccountsOutcome, 1)
	go func() {
		accounts, err := process.AuthAccounts(context.Background(), providerID)
		done <- authAccountsOutcome{accounts: accounts, err: err}
	}()
	return done
}

func TestAuthProvidersEncodesCommandAndMapsResponse(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	done := goAuthProviders(process)
	sent := waitFrameType(t, outbound, authCommandLoginProviders)
	id, _ := sent["id"].(string)
	if id == "" {
		t.Fatalf("get_login_providers frame has no id: %v", sent)
	}
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"get_login_providers","success":true,"data":{"providers":[{"id":"openai-codex","name":"ChatGPT Plus/Pro (Codex Subscription)","available":true,"authenticated":true},{"id":"anthropic","name":"Anthropic (Claude Pro/Max)","available":false,"authenticated":false}]}}`, id))

	outcome := <-done
	if outcome.err != nil {
		t.Fatalf("AuthProviders: %v", outcome.err)
	}
	if len(outcome.providers) != 2 {
		t.Fatalf("providers = %+v", outcome.providers)
	}
	first := outcome.providers[0]
	if first.ID != "openai-codex" || first.Name != "ChatGPT Plus/Pro (Codex Subscription)" || !first.Available || !first.Authenticated {
		t.Fatalf("provider = %+v", first)
	}
	second := outcome.providers[1]
	if second.ID != "anthropic" || second.Available || second.Authenticated {
		t.Fatalf("provider = %+v", second)
	}
	noEvent(t, process.Events(), 100*time.Millisecond)
}

func TestAuthAccountsEncodesCommandAndMapsResponse(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	done := goAuthAccounts(process, "openai-codex")
	sent := waitFrameType(t, outbound, authCommandLogoutAccounts)
	if sent["providerId"] != "openai-codex" {
		t.Fatalf("get_logout_accounts frame = %v", sent)
	}
	id, _ := sent["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"get_logout_accounts","success":true,"data":{"accounts":[{"credentialId":7,"provider":"openai-codex","label":"dev@example.com","detail":"dev@example.com · oauth #7","type":"oauth","active":true},{"credentialId":9,"provider":"openai-codex","label":"API key #9","detail":"stored API key #9","type":"api_key","active":false},{"credentialId":11,"provider":"openai-codex","label":"Other","detail":"other","type":"future","active":false}]}}`, id))

	outcome := <-done
	if outcome.err != nil {
		t.Fatalf("AuthAccounts: %v", outcome.err)
	}
	if len(outcome.accounts) != 3 {
		t.Fatalf("accounts = %+v", outcome.accounts)
	}
	first := outcome.accounts[0]
	if first.CredentialID != 7 || first.Provider != "openai-codex" || first.Label != "dev@example.com" || first.Detail != "dev@example.com · oauth #7" || first.Type != "oauth" || !first.Active {
		t.Fatalf("account = %+v", first)
	}
	if second := outcome.accounts[1]; second.CredentialID != 9 || second.Type != "api_key" || second.Active {
		t.Fatalf("account = %+v", second)
	}
	// An unknown credential type would violate the workspace enum; OAuth is
	// the only kind OMP can start a login for.
	if unknown := outcome.accounts[2]; unknown.Type != "oauth" {
		t.Fatalf("unknown type mapped to %q", unknown.Type)
	}
	noEvent(t, process.Events(), 100*time.Millisecond)
}

func TestAuthLoginEncodesCommand(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	done := make(chan error, 1)
	go func() {
		done <- process.AuthLogin(context.Background(), "anthropic")
	}()
	sent := waitFrameType(t, outbound, authCommandLogin)
	if sent["providerId"] != "anthropic" {
		t.Fatalf("login frame = %v", sent)
	}
	id, _ := sent["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"login","success":true,"data":{"providerId":"anthropic"}}`, id))

	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("AuthLogin: %v", err)
		}
	case <-time.After(eventTimeout):
		t.Fatal("AuthLogin did not return")
	}
	noEvent(t, process.Events(), 100*time.Millisecond)
}

func TestAuthLogoutEncodesCommand(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	done := make(chan error, 1)
	go func() {
		done <- process.AuthLogout(context.Background(), "openai-codex", 7)
	}()
	sent := waitFrameType(t, outbound, authCommandLogout)
	if sent["providerId"] != "openai-codex" || sent["credentialId"] != float64(7) {
		t.Fatalf("logout frame = %v", sent)
	}
	id, _ := sent["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"logout","success":true,"data":{"remainingSource":{"kind":"oauth"}}}`, id))

	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("AuthLogout: %v", err)
		}
	case <-time.After(eventTimeout):
		t.Fatal("AuthLogout did not return")
	}
	noEvent(t, process.Events(), 100*time.Millisecond)
}

func TestAuthFailuresReturnErrors(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	// A rejected read returns OMP's message to the caller.
	done := goAuthProviders(process)
	sent := waitFrameType(t, outbound, authCommandLoginProviders)
	id, _ := sent["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"get_login_providers","success":false,"error":"provider registry unavailable"}`, id))
	outcome := <-done
	if outcome.err == nil || outcome.err.Error() != "OMP get_login_providers failed: provider registry unavailable" {
		t.Fatalf("providers error = %v", outcome.err)
	}

	// A rejected mutation reports OMP's own wording.
	logout := make(chan error, 1)
	go func() {
		logout <- process.AuthLogout(context.Background(), "openai-codex", 7)
	}()
	sent = waitFrameType(t, outbound, authCommandLogout)
	id, _ = sent["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"logout","success":false,"error":"Credential 7 is not stored for openai-codex"}`, id))
	if err := <-logout; err == nil || err.Error() != "OMP logout failed: Credential 7 is not stored for openai-codex" {
		t.Fatalf("logout error = %v", err)
	}

	// Failures are returned, never emitted as an uncorrelated event.
	noEvent(t, process.Events(), 150*time.Millisecond)
}

func TestAuthMalformedResponseReturnsDecodeError(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	done := goAuthProviders(process)
	sent := waitFrameType(t, outbound, authCommandLoginProviders)
	id, _ := sent["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"get_login_providers","success":true,"data":{"providers":"nope"}}`, id))
	outcome := <-done
	if outcome.err == nil {
		t.Fatal("malformed providers response succeeded")
	}

	accounts := goAuthAccounts(process, "openai-codex")
	sent = waitFrameType(t, outbound, authCommandLogoutAccounts)
	id, _ = sent["id"].(string)
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"get_logout_accounts","success":true,"data":{"accounts":42}}`, id))
	if outcome := <-accounts; outcome.err == nil {
		t.Fatal("malformed accounts response succeeded")
	}
}

func TestAuthResponsesCorrelateByCommandID(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, input, outbound := newTestProcess(t, lines[0].Frame)

	first := goAuthProviders(process)
	firstSent := waitFrameType(t, outbound, authCommandLoginProviders)
	firstID, _ := firstSent["id"].(string)

	second := goAuthProviders(process)
	secondSent := waitFrameType(t, outbound, authCommandLoginProviders)
	secondID, _ := secondSent["id"].(string)
	if firstID == secondID {
		t.Fatalf("both requests use id %q", firstID)
	}

	// Answer the newer request first so a shared pending slot would mix them.
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"get_login_providers","success":true,"data":{"providers":[{"id":"second","name":"Second","available":true,"authenticated":false}]}}`, secondID))
	feedLine(t, input, fmt.Sprintf(`{"id":%q,"type":"response","command":"get_login_providers","success":true,"data":{"providers":[{"id":"first","name":"First","available":true,"authenticated":false}]}}`, firstID))

	if outcome := <-second; outcome.err != nil || len(outcome.providers) != 1 || outcome.providers[0].ID != "second" {
		t.Fatalf("second outcome = %+v", outcome)
	}
	if outcome := <-first; outcome.err != nil || len(outcome.providers) != 1 || outcome.providers[0].ID != "first" {
		t.Fatalf("first outcome = %+v", outcome)
	}
}

func TestAuthReturnsContextErrorWhenAbandoned(t *testing.T) {
	lines := loadFixture(t, "omp-19.0.1-rpc-ui-session.jsonl")
	process, _, outbound := newTestProcess(t, lines[0].Frame)

	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() {
		_, err := process.AuthProviders(ctx)
		done <- err
	}()
	_ = waitFrameType(t, outbound, authCommandLoginProviders)
	cancel()
	if err := <-done; err == nil || err != context.Canceled {
		t.Fatalf("abandoned call error = %v", err)
	}
}

func TestCapabilitiesAdvertiseAuth(t *testing.T) {
	if !New(Config{}).Capabilities().Auth {
		t.Fatal("OMP capabilities must advertise auth")
	}
}
