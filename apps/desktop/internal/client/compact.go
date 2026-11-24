package client

import (
	"context"
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// SessionCompact asks core to compact the live session context now. The
// optional instructions steer the summary; an empty string accepts core's
// default. It is a narrow capability separate from CoreClient so the chat
// pane can feature-detect it.
func (c *SocketClient) SessionCompact(ctx context.Context, instructions string) error {
	id := fmt.Sprintf("session-compact-%d", c.nextID.Add(1))
	cmd, err := sessionCompactCommand(id, c.sessionID, instructions)
	if err != nil {
		return err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return err
	}
	if !response.Ok {
		return sessionCompactError(response)
	}
	return nil
}

func sessionCompactError(response protocol.Response) error {
	if response.Error != nil && response.Error.Message != "" {
		return fmt.Errorf("client: session compact: %s", response.Error.Message)
	}
	return fmt.Errorf("client: session compact failed")
}

func sessionCompactCommand(id, sessionID, instructions string) (protocol.Command, error) {
	value := protocol.CommandSessionCompact{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeSessionCompact,
	}
	if instructions = strings.TrimSpace(instructions); instructions != "" {
		value.CustomInstructions = &instructions
	}
	var cmd protocol.Command
	err := cmd.FromCommandSessionCompact(value)
	return cmd, err
}

// SessionCompact emulates core's manual compaction. The fake keeps the last
// instructions so a pane test can assert what the control sent.
func (f *FakeClient) SessionCompact(_ context.Context, instructions string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.compactInstructions = strings.TrimSpace(instructions)
	f.compactCalls++
	return nil
}
