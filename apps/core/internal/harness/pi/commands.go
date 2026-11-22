package pi

import (
	"context"
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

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
		return p.write(outSetSessionName{
			Type: "set_session_name", Id: value.Id, Name: value.Title,
		})
	case string(protocol.CommandTypeModelSet):
		value, err := cmd.AsCommandModelSet()
		if err != nil {
			return err
		}
		provider, modelID := splitModelRef(value.Model)
		if provider == "" || modelID == "" {
			return fmt.Errorf("pi: model must be provider/modelId, got %q", value.Model)
		}
		if err := p.write(outSetModel{
			Type: "set_model", Id: value.Id, Provider: provider, ModelID: modelID,
		}); err != nil {
			return err
		}
		p.rememberModel(value.Model)
		return nil
	case string(protocol.CommandTypeThinkingSet):
		value, err := cmd.AsCommandThinkingSet()
		if err != nil {
			return err
		}
		if err := p.write(outSetThinking{
			Type: "set_thinking_level", Id: value.Id, Level: string(value.Level),
		}); err != nil {
			return err
		}
		p.rememberThinking(string(value.Level))
		return nil
	default:
		return fmt.Errorf("%w: %s", ErrUnsupportedCommand, disc)
	}
}

func (p *Process) sendPrompt(cmd protocol.CommandPrompt) error {
	p.mu.Lock()
	p.turnCount++
	p.turnID = fmt.Sprintf("turn-%s-%d", p.runID, p.turnCount)
	p.requestID = cmd.Id
	p.turnActive = false
	p.turnSettled = false
	p.aborting = false
	p.assistantID = ""
	p.lastStop = ""
	p.lastError = ""
	p.pending = make(map[string]protocol.UiRequest)
	p.mu.Unlock()
	return p.write(outPrompt{Type: "prompt", Id: cmd.Id, Message: cmd.Text, Images: cmd.Images})
}

func (p *Process) sendAbort(cmd protocol.CommandAbort) error {
	p.mu.Lock()
	p.aborting = true
	p.mu.Unlock()
	return p.write(outAbort{Type: "abort", Id: cmd.Id})
}

// outGetState is the health-check command Pi answers without a ready frame.
type outGetState struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

type outPrompt struct {
	Type    string                  `json:"type"`
	Id      string                  `json:"id"`
	Message string                  `json:"message"`
	Images  *[]protocol.PromptImage `json:"images,omitempty"`
}

type outAbort struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

type outUiResponse struct {
	Type  string      `json:"type"`
	Id    string      `json:"id"`
	Value interface{} `json:"value"`
}

func splitModelRef(value string) (string, string) {
	provider, modelID, ok := strings.Cut(strings.TrimSpace(value), "/")
	if !ok {
		return "", ""
	}
	return provider, modelID
}

func (p *Process) rememberModel(model string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.state == nil {
		p.state = &protocol.SessionState{}
	}
	p.state.Model = &model
}

func (p *Process) rememberThinking(level string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.state == nil {
		p.state = &protocol.SessionState{}
	}
	p.state.ThinkingLevel = &level
}
