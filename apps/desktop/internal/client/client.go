// Package client talks to the core daemon of ADR-0006. The desktop uses the
// fake client in Wave 0 and tests; SocketClient is the real JSONL transport.
package client

import (
	"context"
	"errors"
	"fmt"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// ConnState is the desktop's view of the core connection.
type ConnState string

const (
	StateDisconnected ConnState = "disconnected"
	StateConnecting   ConnState = "connecting"
	StateConnected    ConnState = "connected"
)

// CoreStatus is safe to read from the UI thread. Err is displayable and never
// contains secrets.
type CoreStatus struct {
	State    ConnState
	Endpoint string
	Err      string
}

// Connected reports whether commands can be sent.
func (s CoreStatus) Connected() bool { return s.State == StateConnected }

// ErrSnapshotUnavailable is returned by transports that cannot yet request a
// resumable snapshot on their own.
var ErrSnapshotUnavailable = errors.New("client: snapshot request not implemented")

// CoreClient is the desktop's whole surface on core. Send is one command;
// Events is the ordered event stream for the attached session; Snapshot is the
// first attach or reconnect state; Reconnect re-establishes transport.
type CoreClient interface {
	Send(ctx context.Context, cmd protocol.Command) error
	Events() <-chan protocol.Event
	Snapshot(ctx context.Context) (protocol.EventSessionSnapshot, error)
	Reconnect(ctx context.Context) error
	Status() CoreStatus
}

// EventObserver is an optional capability for clients that can let the app
// observe events without taking them away from the single chat consumer. It
// must not replace or widen CoreClient.
type EventObserver interface {
	ObserveEvents(fn func(protocol.Event))
}

// Prompt builds a prompt command for sessionID. It is a small convenience for
// the shell and tests; the wire type stays the contract's.
func Prompt(sessionID, text string) (protocol.Command, error) {
	return PromptWithImages(sessionID, text, nil)
}

// PromptWithImages builds a prompt with inline attachments.
func PromptWithImages(sessionID, text string, images []protocol.PromptImage) (protocol.Command, error) {
	var cmd protocol.Command
	var attachments *[]protocol.PromptImage
	if len(images) > 0 {
		copyImages := append([]protocol.PromptImage(nil), images...)
		attachments = &copyImages
	}
	err := cmd.FromCommandPrompt(protocol.CommandPrompt{
		Id:              fmt.Sprintf("prompt-%d", nextID()),
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Text:            text,
		Images:          attachments,
		Type:            protocol.CommandTypePrompt,
	})
	return cmd, err
}
