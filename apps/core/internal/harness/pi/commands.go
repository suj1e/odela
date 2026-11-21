package pi

import (
	"context"
	"fmt"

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
	return p.write(outPrompt{Type: "prompt", Id: cmd.Id, Message: cmd.Text})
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
	Type    string `json:"type"`
	Id      string `json:"id"`
	Message string `json:"message"`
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
