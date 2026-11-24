package pi

import (
	"context"
	"errors"
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

var _ harness.Compactor = (*Process)(nil)

type outCompact struct {
	Type               string  `json:"type"`
	Id                 string  `json:"id"`
	CustomInstructions *string `json:"customInstructions,omitempty"`
}

// Compact asks Pi to compact the session context and waits for the request's
// response. Pending requests are keyed by id so concurrent compactions never
// share an answer; a failure is returned to the caller, and a success triggers
// a state/context refresh so its usage reflects the rebuilt context.
func (p *Process) Compact(ctx context.Context, customInstructions string) error {
	id := p.newCompactID()
	wait := make(chan error, 1)
	p.mu.Lock()
	if p.compactPending == nil {
		p.compactPending = make(map[string]chan error)
	}
	p.compactPending[id] = wait
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.compactPending, id)
		p.mu.Unlock()
	}()

	frame := outCompact{Type: "compact", Id: id}
	if customInstructions != "" {
		frame.CustomInstructions = &customInstructions
	}
	if err := p.write(frame); err != nil {
		return err
	}
	select {
	case err := <-wait:
		return err
	case <-ctx.Done():
		return ctx.Err()
	case <-p.done:
		return errors.New("pi: process closed")
	}
}

func (p *Process) newCompactID() string {
	p.mu.Lock()
	p.compactSeq++
	seq := p.compactSeq
	p.mu.Unlock()
	return fmt.Sprintf("%s-compact-%d", p.runID, seq)
}

// finishCompactResponse resolves the response for one tracked compaction. It
// reports whether the frame belonged to the adapter so generic handling does
// not turn it into an uncorrelated notice.
func (p *Process) finishCompactResponse(frame *wireFrame) bool {
	if frame.Id == "" {
		return false
	}
	p.mu.Lock()
	wait, tracked := p.compactPending[frame.Id]
	delete(p.compactPending, frame.Id)
	p.mu.Unlock()
	if !tracked {
		return false
	}
	if !frame.Success {
		wait <- fmt.Errorf("pi: compact failed: %s", frameError(frame.Error))
		return true
	}
	p.refreshState()
	wait <- nil
	return true
}
