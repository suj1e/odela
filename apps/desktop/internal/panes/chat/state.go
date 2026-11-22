package chat

import (
	"context"
	"time"
)

// refreshMeta asks core for the live session state, so an OMP process that
// started after the desktop attached can replace a stale cached model or
// thinking level.
func (p *Pane) refreshMeta() {
	p.mu.Lock()
	c := p.client
	sessionID := p.sessionID
	p.mu.Unlock()
	if c == nil || sessionID == "" {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		event, err := c.Snapshot(ctx)
		if err != nil || event.Snapshot.Session.Id != sessionID || event.Snapshot.State == nil {
			return
		}
		state := event.Snapshot.State
		p.mu.Lock()
		if state.Model != nil {
			p.meta.Model = *state.Model
		}
		if state.ThinkingLevel != nil {
			p.meta.Thinking = *state.ThinkingLevel
		}
		p.mu.Unlock()
		p.requestFrame()
	}()
}
