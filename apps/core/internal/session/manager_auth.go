package session

import (
	"context"
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func (m *Manager) authenticator(live *liveSession) (harness.Authenticator, error) {
	process := live.processInstance()
	if process == nil {
		return nil, ErrProcessGone
	}
	auth, ok := process.(harness.Authenticator)
	if !ok {
		return nil, fmt.Errorf("session: auth unsupported by harness")
	}
	return auth, nil
}

func (m *Manager) AuthProviders(ctx context.Context, cmd protocol.CommandAuthProviders) (map[string]interface{}, error) {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return nil, err
	}
	auth, err := m.authenticator(live)
	if err != nil {
		return nil, err
	}
	providers, err := auth.AuthProviders(ctx)
	if err != nil {
		return nil, err
	}
	rows := make([]protocol.AuthProviderResult, 0, len(providers))
	for _, provider := range providers {
		rows = append(rows, protocol.AuthProviderResult{
			Id: provider.ID, Name: provider.Name, Available: provider.Available,
			Authenticated: provider.Authenticated,
		})
	}
	return map[string]interface{}{"providers": rows}, nil
}

func (m *Manager) AuthLogin(ctx context.Context, cmd protocol.CommandAuthLogin) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	auth, err := m.authenticator(live)
	if err != nil {
		return err
	}
	return auth.AuthLogin(ctx, cmd.ProviderId)
}

func (m *Manager) AuthAccounts(ctx context.Context, cmd protocol.CommandAuthAccounts) (map[string]interface{}, error) {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return nil, err
	}
	auth, err := m.authenticator(live)
	if err != nil {
		return nil, err
	}
	accounts, err := auth.AuthAccounts(ctx, cmd.ProviderId)
	if err != nil {
		return nil, err
	}
	rows := make([]protocol.AuthAccountResult, 0, len(accounts))
	for _, account := range accounts {
		rows = append(rows, protocol.AuthAccountResult{
			CredentialId: account.CredentialID, Provider: account.Provider,
			Label: account.Label, Detail: account.Detail,
			Type: protocol.AuthAccountType(account.Type), Active: account.Active,
		})
	}
	return map[string]interface{}{"accounts": rows}, nil
}

func (m *Manager) AuthLogout(ctx context.Context, cmd protocol.CommandAuthLogout) error {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return err
	}
	auth, err := m.authenticator(live)
	if err != nil {
		return err
	}
	return auth.AuthLogout(ctx, cmd.ProviderId, cmd.CredentialId)
}
