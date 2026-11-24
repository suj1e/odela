package client

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// SessionEntries lists the session tree entries, optionally since a cursor.
func (c *SocketClient) SessionEntries(ctx context.Context, since string) (protocol.SessionTree, error) {
	id := fmt.Sprintf("session-entries-%d", c.nextID.Add(1))
	cmd, err := sessionEntriesCommand(id, c.sessionID, since)
	if err != nil {
		return protocol.SessionTree{}, err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return protocol.SessionTree{}, err
	}
	if !response.Ok {
		return protocol.SessionTree{}, sessionTreeError("entries", response)
	}
	return sessionTreeFromResult(response.Result)
}

// SessionTree reads the full session entry tree and active leaf.
func (c *SocketClient) SessionTree(ctx context.Context) (protocol.SessionTree, error) {
	id := fmt.Sprintf("session-tree-%d", c.nextID.Add(1))
	cmd, err := sessionTreeCommand(id, c.sessionID)
	if err != nil {
		return protocol.SessionTree{}, err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return protocol.SessionTree{}, err
	}
	if !response.Ok {
		return protocol.SessionTree{}, sessionTreeError("tree", response)
	}
	return sessionTreeFromResult(response.Result)
}

// SessionBranch moves the session leaf to an existing entry.
func (c *SocketClient) SessionBranch(ctx context.Context, entryID string) error {
	id := fmt.Sprintf("session-branch-%d", c.nextID.Add(1))
	cmd, err := sessionBranchCommand(id, c.sessionID, entryID)
	if err != nil {
		return err
	}
	return c.sessionTreeAction(ctx, id, "branch", cmd)
}

// SessionFork forks the session at entryID, or at the current leaf when
// entryID is empty.
func (c *SocketClient) SessionFork(ctx context.Context, entryID string) error {
	id := fmt.Sprintf("session-fork-%d", c.nextID.Add(1))
	cmd, err := sessionForkCommand(id, c.sessionID, entryID)
	if err != nil {
		return err
	}
	return c.sessionTreeAction(ctx, id, "fork", cmd)
}

// SessionNavigate moves the leaf to entryID, optionally summarizing the
// abandoned branch with custom instructions.
func (c *SocketClient) SessionNavigate(ctx context.Context, entryID string, summarize bool, instructions string) error {
	id := fmt.Sprintf("session-navigate-%d", c.nextID.Add(1))
	cmd, err := sessionNavigateCommand(id, c.sessionID, entryID, summarize, instructions)
	if err != nil {
		return err
	}
	return c.sessionTreeAction(ctx, id, "navigate", cmd)
}

// SessionLabel sets entryID's label; an empty label clears it.
func (c *SocketClient) SessionLabel(ctx context.Context, entryID, label string) error {
	id := fmt.Sprintf("session-label-%d", c.nextID.Add(1))
	cmd, err := sessionLabelCommand(id, c.sessionID, entryID, label)
	if err != nil {
		return err
	}
	return c.sessionTreeAction(ctx, id, "label", cmd)
}

func (c *SocketClient) sessionTreeAction(ctx context.Context, id, operation string, cmd protocol.Command) error {
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return err
	}
	if !response.Ok {
		return sessionTreeError(operation, response)
	}
	return nil
}

func sessionTreeError(operation string, response protocol.Response) error {
	if response.Error != nil && response.Error.Message != "" {
		return fmt.Errorf("client: session %s: %s", operation, response.Error.Message)
	}
	return fmt.Errorf("client: session %s failed", operation)
}

func sessionEntriesCommand(id, sessionID, since string) (protocol.Command, error) {
	value := protocol.CommandSessionEntries{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeSessionEntries,
	}
	if since = strings.TrimSpace(since); since != "" {
		value.Since = &since
	}
	var cmd protocol.Command
	err := cmd.FromCommandSessionEntries(value)
	return cmd, err
}

func sessionTreeCommand(id, sessionID string) (protocol.Command, error) {
	value := protocol.CommandSessionTree{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeSessionTree,
	}
	var cmd protocol.Command
	err := cmd.FromCommandSessionTree(value)
	return cmd, err
}

func sessionBranchCommand(id, sessionID, entryID string) (protocol.Command, error) {
	value := protocol.CommandSessionBranch{
		EntryId:         strings.TrimSpace(entryID),
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeSessionBranch,
	}
	var cmd protocol.Command
	err := cmd.FromCommandSessionBranch(value)
	return cmd, err
}

func sessionForkCommand(id, sessionID, entryID string) (protocol.Command, error) {
	value := protocol.CommandSessionFork{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeSessionFork,
	}
	if entryID = strings.TrimSpace(entryID); entryID != "" {
		value.EntryId = &entryID
	}
	var cmd protocol.Command
	err := cmd.FromCommandSessionFork(value)
	return cmd, err
}

func sessionNavigateCommand(id, sessionID, entryID string, summarize bool, instructions string) (protocol.Command, error) {
	value := protocol.CommandSessionNavigate{
		EntryId:         strings.TrimSpace(entryID),
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Summarize:       &summarize,
		Type:            protocol.CommandTypeSessionNavigate,
	}
	if instructions = strings.TrimSpace(instructions); instructions != "" {
		value.CustomInstructions = &instructions
	}
	var cmd protocol.Command
	err := cmd.FromCommandSessionNavigate(value)
	return cmd, err
}

func sessionLabelCommand(id, sessionID, entryID, label string) (protocol.Command, error) {
	label = strings.TrimSpace(label)
	value := protocol.CommandSessionLabel{
		EntryId:         strings.TrimSpace(entryID),
		Id:              id,
		Label:           &label,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeSessionLabel,
	}
	var cmd protocol.Command
	err := cmd.FromCommandSessionLabel(value)
	return cmd, err
}

// sessionTreeFromResult decodes core's {entries,leafId} result.
func sessionTreeFromResult(result *map[string]interface{}) (protocol.SessionTree, error) {
	if result == nil {
		return protocol.SessionTree{}, nil
	}
	data, err := json.Marshal(*result)
	if err != nil {
		return protocol.SessionTree{}, fmt.Errorf("client: decode session tree: %w", err)
	}
	var tree protocol.SessionTree
	if err := json.Unmarshal(data, &tree); err != nil {
		return protocol.SessionTree{}, fmt.Errorf("client: decode session tree: %w", err)
	}
	return tree, nil
}
