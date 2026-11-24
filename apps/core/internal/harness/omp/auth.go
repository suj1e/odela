package omp

import (
	"context"
	"encoding/json"
	"fmt"
	"sync/atomic"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

// authSeq keeps auth command ids distinct even when the clock repeats.
var authSeq atomic.Uint64

var _ harness.Authenticator = (*Process)(nil)

const (
	authCommandLoginProviders = "get_login_providers"
	authCommandLogin          = "login"
	authCommandLogoutAccounts = "get_logout_accounts"
	authCommandLogout         = "logout"
)

// authResult is the answer to one tracked auth command. Exactly one field is
// set: providers and accounts for reads, err for every failure. Login and
// logout are mutations, so their success carries no payload.
type authResult struct {
	providers []harness.AuthProvider
	accounts  []harness.AuthAccount
	err       error
}

// wireAuthProvider is one entry of get_login_providers' `providers` array.
type wireAuthProvider struct {
	Id            string `json:"id"`
	Name          string `json:"name"`
	Available     bool   `json:"available"`
	Authenticated bool   `json:"authenticated"`
}

// wireAuthAccount is one entry of get_logout_accounts' `accounts` array.
// OMP sorts these active-first and only exposes credentials it can remove.
type wireAuthAccount struct {
	CredentialId int    `json:"credentialId"`
	Provider     string `json:"provider"`
	Label        string `json:"label"`
	Detail       string `json:"detail"`
	Type         string `json:"type"`
	Active       bool   `json:"active"`
}

type outGetLoginProviders struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

type outLogin struct {
	Type       string `json:"type"`
	Id         string `json:"id"`
	ProviderId string `json:"providerId"`
}

type outGetLogoutAccounts struct {
	Type       string `json:"type"`
	Id         string `json:"id"`
	ProviderId string `json:"providerId"`
}

type outLogout struct {
	Type         string `json:"type"`
	Id           string `json:"id"`
	ProviderId   string `json:"providerId"`
	CredentialId int    `json:"credentialId"`
}

// AuthProviders lists the OAuth providers OMP can start a login for.
func (p *Process) AuthProviders(ctx context.Context) ([]harness.AuthProvider, error) {
	id := newAuthID(authCommandLoginProviders)
	result, err := p.awaitAuth(ctx, id, outGetLoginProviders{Type: authCommandLoginProviders, Id: id})
	if err != nil {
		return nil, err
	}
	return result.providers, nil
}

// AuthLogin starts OMP's OAuth flow for one provider. OMP emits the browser
// hand-off as an open_url UI request and answers only when the flow ends.
func (p *Process) AuthLogin(ctx context.Context, providerID string) error {
	id := newAuthID(authCommandLogin)
	result, err := p.awaitAuth(ctx, id, outLogin{
		Type: authCommandLogin, Id: id, ProviderId: providerID,
	})
	if err != nil {
		return err
	}
	return result.err
}

// AuthAccounts lists the stored credentials OMP can remove for one provider.
func (p *Process) AuthAccounts(ctx context.Context, providerID string) ([]harness.AuthAccount, error) {
	id := newAuthID(authCommandLogoutAccounts)
	result, err := p.awaitAuth(ctx, id, outGetLogoutAccounts{
		Type: authCommandLogoutAccounts, Id: id, ProviderId: providerID,
	})
	if err != nil {
		return nil, err
	}
	return result.accounts, nil
}

// AuthLogout removes one stored credential. OMP keeps the provider's other
// credentials and reports the remaining source, which the caller derives from
// a fresh AuthAccounts read.
func (p *Process) AuthLogout(ctx context.Context, providerID string, credentialID int) error {
	id := newAuthID(authCommandLogout)
	result, err := p.awaitAuth(ctx, id, outLogout{
		Type:         authCommandLogout,
		Id:           id,
		ProviderId:   providerID,
		CredentialId: credentialID,
	})
	if err != nil {
		return err
	}
	return result.err
}

func newAuthID(command string) string {
	// The clock alone repeats on platforms with coarse timers, and two
	// concurrent auth calls must never share a pending slot.
	return fmt.Sprintf("auth-%s-%d-%d", command, time.Now().UnixNano(), authSeq.Add(1))
}

// awaitAuth writes one auth frame and waits for the response with its id.
// Responses are correlated by id so concurrent requests never share an answer;
// a failure is returned to the caller instead of becoming a workspace event.
func (p *Process) awaitAuth(ctx context.Context, id string, frame interface{}) (authResult, error) {
	wait := make(chan authResult, 1)
	p.mu.Lock()
	if p.authPending == nil {
		p.authPending = make(map[string]chan authResult)
	}
	p.authPending[id] = wait
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.authPending, id)
		p.mu.Unlock()
	}()

	if err := p.write(frame); err != nil {
		return authResult{}, err
	}
	select {
	case result := <-wait:
		return result, result.err
	case <-ctx.Done():
		return authResult{}, ctx.Err()
	}
}

// finishAuthResponse resolves a tracked auth command by its id. It reports
// whether the frame belonged to an auth call so generic response handling does
// not emit a second, uncorrelated error for it.
func (p *Process) finishAuthResponse(frame *wireFrame) bool {
	if frame.Id == "" {
		return false
	}
	p.mu.Lock()
	wait, tracked := p.authPending[frame.Id]
	if tracked {
		delete(p.authPending, frame.Id)
	}
	p.mu.Unlock()
	if !tracked {
		return false
	}

	if !frame.Success {
		message := fmt.Sprintf("OMP %s failed", frame.Command)
		if detail := responseErrorMessage(frame.Error); detail != "" {
			message += ": " + detail
		}
		wait <- authResult{err: fmt.Errorf("%s", message)}
		return true
	}

	switch frame.Command {
	case authCommandLoginProviders:
		result, err := decodeAuthProviders(frame.Data)
		wait <- authResult{providers: result, err: err}
	case authCommandLogoutAccounts:
		result, err := decodeAuthAccounts(frame.Data)
		wait <- authResult{accounts: result, err: err}
	default:
		// Login and logout are mutations: success carries no data the
		// adapter needs, and their effect is visible in a later read.
		wait <- authResult{}
	}
	return true
}

func decodeAuthProviders(data json.RawMessage) ([]harness.AuthProvider, error) {
	var payload struct {
		Providers []wireAuthProvider `json:"providers"`
	}
	if err := json.Unmarshal(data, &payload); err != nil {
		return nil, fmt.Errorf("omp: decode %s response: %w", authCommandLoginProviders, err)
	}
	providers := make([]harness.AuthProvider, 0, len(payload.Providers))
	for _, provider := range payload.Providers {
		providers = append(providers, provider.toWorkspace())
	}
	return providers, nil
}

func decodeAuthAccounts(data json.RawMessage) ([]harness.AuthAccount, error) {
	var payload struct {
		Accounts []wireAuthAccount `json:"accounts"`
	}
	if err := json.Unmarshal(data, &payload); err != nil {
		return nil, fmt.Errorf("omp: decode %s response: %w", authCommandLogoutAccounts, err)
	}
	accounts := make([]harness.AuthAccount, 0, len(payload.Accounts))
	for _, account := range payload.Accounts {
		accounts = append(accounts, account.toWorkspace())
	}
	return accounts, nil
}

// toWorkspace maps one OMP provider entry onto the workspace contract.
func (v wireAuthProvider) toWorkspace() harness.AuthProvider {
	return harness.AuthProvider{
		ID:            v.Id,
		Name:          v.Name,
		Available:     v.Available,
		Authenticated: v.Authenticated,
	}
}

// toWorkspace maps one OMP credential entry onto the workspace contract.
// Unknown credential types fall back to OAuth, the only kind OMP can log in.
func (v wireAuthAccount) toWorkspace() harness.AuthAccount {
	kind := v.Type
	if kind != "api_key" && kind != "oauth" {
		kind = "oauth"
	}
	return harness.AuthAccount{
		CredentialID: v.CredentialId,
		Provider:     v.Provider,
		Label:        v.Label,
		Detail:       v.Detail,
		Type:         kind,
		Active:       v.Active,
	}
}
