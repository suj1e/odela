package omp

import (
	"context"
	"errors"
	"fmt"
)

// compactCommand is the OMP RPC command that compacts the live context.
const compactCommand = "compact"

// Compact asks OMP to compact the live session context and waits for OMP's
// response. OMP answers only after the compaction committed, so a nil error
// means the new context is already in place.
func (p *Process) Compact(ctx context.Context, customInstructions string) error {
	id := "compact-" + newRunID()
	wait := make(chan error, 1)

	p.mu.Lock()
	if p.compactPending == nil {
		p.compactPending = make(map[string]chan error)
	}
	p.compactPending[id] = wait
	p.mu.Unlock()

	// A response may arrive before or after this cleanup; deleting twice is
	// harmless and the buffered channel never blocks the frame loop.
	defer func() {
		p.mu.Lock()
		delete(p.compactPending, id)
		p.mu.Unlock()
	}()

	frame := outCompact{Type: compactCommand, Id: id}
	if customInstructions != "" {
		instructions := customInstructions
		frame.CustomInstructions = &instructions
	}
	if err := p.write(frame); err != nil {
		return err
	}

	select {
	case err := <-wait:
		if err == nil {
			p.refreshState()
		}
		return err
	case <-ctx.Done():
		return ctx.Err()
	}
}

// failPendingCompaction completes callers waiting on a compaction when the
// frame loop ends without a response. A pending Compact must never hang or
// report success just because the process went away.
func (p *Process) failPendingCompaction() {
	p.mu.Lock()
	pending := p.compactPending
	p.compactPending = make(map[string]chan error)
	p.mu.Unlock()

	for _, wait := range pending {
		select {
		case wait <- errors.New("omp: process ended before compaction completed"):
		default:
		}
	}
}

// finishCompactResponse resolves a compact response by id. It always reports
// true for a compact response, even after the caller cancelled, so a late
// failure does not surface as an uncorrelated workspace error.
func (p *Process) finishCompactResponse(frame *wireFrame) bool {
	if frame.Command != compactCommand {
		return false
	}

	p.mu.Lock()
	wait := p.compactPending[frame.Id]
	delete(p.compactPending, frame.Id)
	p.mu.Unlock()

	if wait == nil {
		return true
	}
	if frame.Success {
		wait <- nil
		return true
	}

	message := responseErrorMessage(frame.Error)
	if message == "" {
		message = "OMP compact failed"
	}
	wait <- fmt.Errorf("omp: compact failed: %s", message)
	return true
}
