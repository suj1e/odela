package pi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
)

// actionResult is one one-shot RPC reply. Data stays raw so each caller can
// decode the command-specific payload; failures are returned instead of
// becoming uncorrelated workspace errors.
type actionResult struct {
	data json.RawMessage
	err  error
}

type outNewSession struct {
	Type          string  `json:"type"`
	Id            string  `json:"id"`
	ParentSession *string `json:"parentSession,omitempty"`
}

type outGetAvailableThinkingLevels struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

// NewSession starts a fresh Pi session in the same process. Pi answers
// cancelled when an extension vetoes the switch. On success the process-local
// native session identity is refreshed so a snapshot never advertises the old
// file. The workspace has no session.new command yet; core still creates new
// sessions through the session manager.
func (p *Process) NewSession(ctx context.Context, parentSession string) (bool, error) {
	id := p.newActionID("new-session")
	frame := outNewSession{Type: "new_session", Id: id}
	if parentSession != "" {
		frame.ParentSession = &parentSession
	}
	raw, err := p.awaitAction(ctx, id, frame)
	if err != nil {
		return false, err
	}
	var data struct {
		Cancelled bool `json:"cancelled"`
	}
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &data); err != nil {
			return false, fmt.Errorf("pi: decode new_session response: %w", err)
		}
	}
	if data.Cancelled {
		return true, nil
	}
	p.mu.Lock()
	p.nativeFile = ""
	p.nativeID = ""
	p.sessionName = ""
	p.transcript = nil
	p.messageIDs = make(map[string]int)
	p.mu.Unlock()
	if err := p.refreshStateSync(ctx); err != nil {
		return false, err
	}
	return false, nil
}

// AvailableThinkingLevels asks Pi for the levels its current model supports.
// The model picker derives levels from the catalog; this command is the
// authoritative answer for the live model and is exposed for the integration
// owner to wire once the workspace query contract gains an op.
func (p *Process) AvailableThinkingLevels(ctx context.Context) ([]string, error) {
	id := p.newActionID("thinking-levels")
	raw, err := p.awaitAction(ctx, id, outGetAvailableThinkingLevels{
		Type: "get_available_thinking_levels", Id: id,
	})
	if err != nil {
		return nil, err
	}
	var data struct {
		Levels []string `json:"levels"`
	}
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &data); err != nil {
			return nil, fmt.Errorf("pi: decode get_available_thinking_levels response: %w", err)
		}
	}
	return data.Levels, nil
}

func (p *Process) newActionID(kind string) string {
	p.mu.Lock()
	p.actionSeq++
	seq := p.actionSeq
	p.mu.Unlock()
	return fmt.Sprintf("%s-action-%s-%d", p.runID, kind, seq)
}

func (p *Process) awaitAction(ctx context.Context, id string, frame interface{}) (json.RawMessage, error) {
	wait := make(chan actionResult, 1)
	p.mu.Lock()
	if p.actionPending == nil {
		p.actionPending = make(map[string]chan actionResult)
	}
	p.actionPending[id] = wait
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.actionPending, id)
		p.mu.Unlock()
	}()

	if err := p.write(frame); err != nil {
		return nil, err
	}
	select {
	case result := <-wait:
		return result.data, result.err
	case <-ctx.Done():
		return nil, ctx.Err()
	case <-p.done:
		return nil, errors.New("pi: process closed")
	}
}

// finishActionResponse resolves one tracked one-shot request. It reports
// whether the frame belonged to the adapter so the normal response switch does
// not turn it into an uncorrelated notice.
func (p *Process) finishActionResponse(frame *wireFrame) bool {
	if frame.Id == "" {
		return false
	}
	p.mu.Lock()
	wait, tracked := p.actionPending[frame.Id]
	if tracked {
		delete(p.actionPending, frame.Id)
	}
	p.mu.Unlock()
	if !tracked {
		return false
	}
	if !frame.Success {
		wait <- actionResult{err: fmt.Errorf("pi: %s failed: %s", frame.Command, frameError(frame.Error))}
		return true
	}
	wait <- actionResult{data: frame.Data}
	return true
}
