package client

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// AuthProviders lists the OAuth providers the harness can sign in to.
func (c *SocketClient) AuthProviders(ctx context.Context) ([]protocol.AuthProvider, error) {
	id := fmt.Sprintf("auth-providers-%d", c.nextID.Add(1))
	cmd, err := authProvidersCommand(id, c.sessionID)
	if err != nil {
		return nil, err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return nil, err
	}
	if !response.Ok || response.Result == nil {
		return nil, authCommandError("providers", response)
	}
	return authProvidersFromResult(response.Result)
}

// AuthLogin starts one provider's OAuth flow. The harness answers only when
// the flow ends, so callers should keep this off the UI thread and expect an
// open_url UI request while it runs.
func (c *SocketClient) AuthLogin(ctx context.Context, providerID string) error {
	id := fmt.Sprintf("auth-login-%d", c.nextID.Add(1))
	cmd, err := authLoginCommand(id, c.sessionID, providerID)
	if err != nil {
		return err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return err
	}
	if !response.Ok {
		return authCommandError("login", response)
	}
	return nil
}

// AuthAccounts lists the credentials stored for one provider.
func (c *SocketClient) AuthAccounts(ctx context.Context, providerID string) ([]protocol.AuthAccount, error) {
	id := fmt.Sprintf("auth-accounts-%d", c.nextID.Add(1))
	cmd, err := authAccountsCommand(id, c.sessionID, providerID)
	if err != nil {
		return nil, err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return nil, err
	}
	if !response.Ok || response.Result == nil {
		return nil, authCommandError("accounts", response)
	}
	return authAccountsFromResult(response.Result)
}

// AuthLogout removes one stored provider credential.
func (c *SocketClient) AuthLogout(ctx context.Context, providerID string, credentialID int) error {
	id := fmt.Sprintf("auth-logout-%d", c.nextID.Add(1))
	cmd, err := authLogoutCommand(id, c.sessionID, providerID, credentialID)
	if err != nil {
		return err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return err
	}
	if !response.Ok {
		return authCommandError("logout", response)
	}
	return nil
}

func authProvidersCommand(id, sessionID string) (protocol.Command, error) {
	var cmd protocol.Command
	err := cmd.FromCommandAuthProviders(protocol.CommandAuthProviders{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeAuthProviders,
	})
	return cmd, err
}

func authLoginCommand(id, sessionID, providerID string) (protocol.Command, error) {
	var cmd protocol.Command
	err := cmd.FromCommandAuthLogin(protocol.CommandAuthLogin{
		Id:              id,
		ProtocolVersion: protocol.V1,
		ProviderId:      providerID,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeAuthLogin,
	})
	return cmd, err
}

func authAccountsCommand(id, sessionID, providerID string) (protocol.Command, error) {
	var cmd protocol.Command
	err := cmd.FromCommandAuthAccounts(protocol.CommandAuthAccounts{
		Id:              id,
		ProtocolVersion: protocol.V1,
		ProviderId:      providerID,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeAuthAccounts,
	})
	return cmd, err
}

func authLogoutCommand(id, sessionID, providerID string, credentialID int) (protocol.Command, error) {
	var cmd protocol.Command
	err := cmd.FromCommandAuthLogout(protocol.CommandAuthLogout{
		CredentialId:    credentialID,
		Id:              id,
		ProtocolVersion: protocol.V1,
		ProviderId:      providerID,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeAuthLogout,
	})
	return cmd, err
}

func authCommandError(operation string, response protocol.Response) error {
	if response.Error != nil && response.Error.Message != "" {
		return fmt.Errorf("client: auth %s: %s", operation, response.Error.Message)
	}
	return fmt.Errorf("client: auth %s failed", operation)
}

// authProvidersFromResult accepts {providers:[...]}; a missing or null
// providers list means the harness has no OAuth providers.
func authProvidersFromResult(result *map[string]interface{}) ([]protocol.AuthProvider, error) {
	if result == nil {
		return nil, nil
	}
	value, ok := (*result)["providers"]
	if !ok || value == nil {
		return nil, nil
	}
	raw, err := json.Marshal(value)
	if err != nil {
		return nil, fmt.Errorf("client: decode auth providers: %w", err)
	}
	var providers []protocol.AuthProvider
	if err := json.Unmarshal(raw, &providers); err != nil {
		return nil, fmt.Errorf("client: decode auth providers: %w", err)
	}
	return providers, nil
}

// authAccountsFromResult accepts {accounts:[...]}; a missing or null list
// means the provider has no removable credentials.
func authAccountsFromResult(result *map[string]interface{}) ([]protocol.AuthAccount, error) {
	if result == nil {
		return nil, nil
	}
	value, ok := (*result)["accounts"]
	if !ok || value == nil {
		return nil, nil
	}
	raw, err := json.Marshal(value)
	if err != nil {
		return nil, fmt.Errorf("client: decode auth accounts: %w", err)
	}
	var accounts []protocol.AuthAccount
	if err := json.Unmarshal(raw, &accounts); err != nil {
		return nil, fmt.Errorf("client: decode auth accounts: %w", err)
	}
	return accounts, nil
}
