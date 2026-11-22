package chat

import "github.com/suj1e/odela/apps/desktop/internal/protocol"

func (p *Pane) dispatchActivity(ev protocol.Event) {
	kind, err := ev.Discriminator()
	if err != nil {
		return
	}
	switch kind {
	case string(protocol.EventTypeToolStarted),
		string(protocol.EventTypeToolUpdated),
		string(protocol.EventTypeToolCompleted),
		string(protocol.EventTypeSubagentUpdated):
	default:
		return
	}
	p.mu.Lock()
	fn := p.onActivity
	p.mu.Unlock()
	if fn != nil {
		fn()
	}
}
