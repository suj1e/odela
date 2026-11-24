package pi

import (
	"context"
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// pendingCommand records what a mutating command asked for. State changes only
// after Pi confirms the command, so a rejected request never looks applied.
type pendingCommand struct {
	kind  string
	value string
}

// Send encodes one workspace command into Pi frames.
func (p *Process) Send(ctx context.Context, cmd protocol.Command) error {
	disc, err := cmd.Discriminator()
	if err != nil {
		return err
	}
	switch disc {
	case string(protocol.CommandTypePrompt):
		value, err := cmd.AsCommandPrompt()
		if err != nil {
			return err
		}
		return p.sendPrompt(value)
	case string(protocol.CommandTypeAbort):
		value, err := cmd.AsCommandAbort()
		if err != nil {
			return err
		}
		return p.sendAbort(value)
	case string(protocol.CommandTypeUiResponse):
		value, err := cmd.AsCommandUiResponse()
		if err != nil {
			return err
		}
		return p.sendUIResponse(value)
	case string(protocol.CommandTypeSessionRename):
		value, err := cmd.AsCommandSessionRename()
		if err != nil {
			return err
		}
		p.trackCommand(value.Id, "name", value.Title)
		if err := p.write(outSetSessionName{
			Type: "set_session_name", Id: value.Id, Name: value.Title,
		}); err != nil {
			p.dropCommand(value.Id)
			return err
		}
		return nil
	case string(protocol.CommandTypeModelSet):
		value, err := cmd.AsCommandModelSet()
		if err != nil {
			return err
		}
		provider, modelID := splitModelRef(value.Model)
		if provider == "" || modelID == "" {
			return fmt.Errorf("pi: model must be provider/modelId, got %q", value.Model)
		}
		p.trackCommand(value.Id, "model", value.Model)
		if err := p.write(outSetModel{
			Type: "set_model", Id: value.Id, Provider: provider, ModelID: modelID,
		}); err != nil {
			p.dropCommand(value.Id)
			return err
		}
		return nil
	case string(protocol.CommandTypeThinkingSet):
		value, err := cmd.AsCommandThinkingSet()
		if err != nil {
			return err
		}
		level := string(value.Level)
		if level == string(protocol.ThinkingLevelAuto) {
			// Pi has no auto level; reject locally instead of sending a request
			// the harness is guaranteed to refuse.
			return fmt.Errorf("%w: thinking level %q", ErrUnsupportedCommand, level)
		}
		p.trackCommand(value.Id, "thinking", level)
		if err := p.write(outSetThinking{
			Type: "set_thinking_level", Id: value.Id, Level: level,
		}); err != nil {
			p.dropCommand(value.Id)
			return err
		}
		return nil
	case string(protocol.CommandTypeQueueClear):
		value, err := cmd.AsCommandQueueClear()
		if err != nil {
			return err
		}
		return p.write(outClearQueue{Type: "clear_queue", Id: value.Id})
	case string(protocol.CommandTypeQueueRemove):
		// Pi 1.6.0 only exposes whole-queue clearing; there is no per-message
		// remove, so fail loudly instead of silently dropping the request.
		if _, err := cmd.AsCommandQueueRemove(); err != nil {
			return err
		}
		return fmt.Errorf("%w: %s (Pi 1.6.0 can only clear the whole queue)", ErrUnsupportedCommand, disc)
	case string(protocol.CommandTypeQueuePromote):
		if _, err := cmd.AsCommandQueuePromote(); err != nil {
			return err
		}
		return fmt.Errorf("%w: %s (Pi 1.6.0 can only clear the whole queue)", ErrUnsupportedCommand, disc)
	default:
		return fmt.Errorf("%w: %s", ErrUnsupportedCommand, disc)
	}
}

func (p *Process) sendPrompt(cmd protocol.CommandPrompt) error {
	out := outPrompt{Type: "prompt", Id: cmd.Id, Message: cmd.Text, Images: cmd.Images}
	if cmd.StreamingBehavior != nil {
		// A steering/follow-up prompt joins the active run instead of starting
		// a turn. Leave request/turn state alone so turn_start and
		// prompt completion stay correlated with the original prompt.
		behavior := string(*cmd.StreamingBehavior)
		switch behavior {
		case string(protocol.PromptStreamingBehaviorSteer),
			string(protocol.PromptStreamingBehaviorFollowUp):
		default:
			return fmt.Errorf("pi: unsupported streamingBehavior %q", behavior)
		}
		out.StreamingBehavior = &behavior
		return p.write(out)
	}
	p.mu.Lock()
	p.aborting = false
	p.lastStop = ""
	p.lastError = ""
	p.assistantID = ""
	if p.turnActive {
		// Pi rejects a plain prompt during a run; remember the id in case it is
		// accepted later (a queued prompt keeps its own correlation).
		p.pendingPromptID = cmd.Id
	} else {
		p.requestID = cmd.Id
		p.turnID = ""
		p.turnSettled = true
		p.pending = make(map[string]protocol.UiRequest)
	}
	p.mu.Unlock()
	return p.write(out)
}

func (p *Process) sendAbort(cmd protocol.CommandAbort) error {
	p.mu.Lock()
	p.aborting = true
	p.mu.Unlock()
	return p.write(outAbort{Type: "abort", Id: cmd.Id})
}

func (p *Process) trackCommand(id, kind, value string) {
	if id == "" {
		return
	}
	p.mu.Lock()
	p.pendingCmds[id] = pendingCommand{kind: kind, value: value}
	p.mu.Unlock()
}

func (p *Process) dropCommand(id string) {
	p.mu.Lock()
	delete(p.pendingCmds, id)
	p.mu.Unlock()
}

// takeCommand removes and returns the intent recorded for one response id.
func (p *Process) takeCommand(id string) (pendingCommand, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	pending, ok := p.pendingCmds[id]
	delete(p.pendingCmds, id)
	return pending, ok
}

// outGetState is the health-check command Pi answers without a ready frame.
type outGetState struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

type outGetSessionStats struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

type outGetCommands struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

type outPrompt struct {
	Type    string                  `json:"type"`
	Id      string                  `json:"id"`
	Message string                  `json:"message"`
	Images  *[]protocol.PromptImage `json:"images,omitempty"`
	// StreamingBehavior queues the prompt against the active run. Pi requires
	// it while streaming; absent for a normal turn-starting prompt.
	StreamingBehavior *string `json:"streamingBehavior,omitempty"`
}

type outClearQueue struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

type outAbort struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

func splitModelRef(value string) (string, string) {
	provider, modelID, ok := strings.Cut(strings.TrimSpace(value), "/")
	if !ok {
		return "", ""
	}
	return provider, modelID
}
