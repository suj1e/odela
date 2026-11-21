package control

import (
	"context"
	"sync"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Dispatcher executes a contract command. The desktop wires its shell,
// browser and files handlers to this interface; tests use FakeDispatcher.
// Results are the command's `data` object. Returning an *Error keeps its
// stable code; any other error becomes `internal`.
type Dispatcher interface {
	Dispatch(ctx context.Context, command protocol.ControlCommandName, args map[string]any) (map[string]any, error)
}

// DispatcherFunc adapts a function to Dispatcher.
type DispatcherFunc func(ctx context.Context, command protocol.ControlCommandName, args map[string]any) (map[string]any, error)

// Dispatch implements Dispatcher.
func (f DispatcherFunc) Dispatch(ctx context.Context, command protocol.ControlCommandName, args map[string]any) (map[string]any, error) {
	return f(ctx, command, args)
}

// FakeDispatcher is the test fake for the pane, browser and files handlers. It
// records every request and returns Result (or Err) unchanged.
type FakeDispatcher struct {
	// Handle, when set, replaces the canned Result/Err behaviour.
	Handle func(ctx context.Context, command protocol.ControlCommandName, args map[string]any) (map[string]any, error)

	mu       sync.Mutex
	requests []protocol.ControlRequest
	result   map[string]any
	err      error
}

// SetResult sets the response returned by subsequent dispatches.
func (f *FakeDispatcher) SetResult(result map[string]any) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.result = result
}

// SetError sets the error returned by subsequent dispatches.
func (f *FakeDispatcher) SetError(err error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.err = err
}

// Requests returns a copy of the recorded requests.
func (f *FakeDispatcher) Requests() []protocol.ControlRequest {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := make([]protocol.ControlRequest, len(f.requests))
	copy(out, f.requests)
	return out
}

// Dispatch implements Dispatcher.
func (f *FakeDispatcher) Dispatch(ctx context.Context, command protocol.ControlCommandName, args map[string]any) (map[string]any, error) {
	f.mu.Lock()
	f.requests = append(f.requests, protocol.ControlRequest{
		Id:              "fake",
		ProtocolVersion: protocol.ControlV1,
		Command:         command,
		Args:            args,
	})
	handle := f.Handle
	result := f.result
	err := f.err
	f.mu.Unlock()

	if handle != nil {
		return handle(ctx, command, args)
	}
	if err != nil {
		return nil, err
	}
	return result, nil
}
