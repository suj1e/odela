package omp

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// Send encodes one workspace command into OMP frames.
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
	case string(protocol.CommandTypeModelSet):
		value, err := cmd.AsCommandModelSet()
		if err != nil {
			return err
		}
		return p.write(outSetModel{Type: "set_model", Id: value.Id, Model: value.Model})
	case string(protocol.CommandTypeThinkingSet):
		value, err := cmd.AsCommandThinkingSet()
		if err != nil {
			return err
		}
		return p.write(outSetThinking{Type: "set_thinking_level", Id: value.Id, Level: string(value.Level)})
	default:
		return fmt.Errorf("%w: %s", ErrUnsupportedCommand, disc)
	}
}

func (p *Process) sendPrompt(cmd protocol.CommandPrompt) error {
	p.mu.Lock()
	p.turnCount++
	p.turnID = fmt.Sprintf("turn-%s-%d", p.runID, p.turnCount)
	p.promptID = cmd.Id
	p.turnStarted = false
	p.turnSettled = false
	p.aborting = false
	p.settleEmitted = false
	p.lastStatus = ""
	p.lastResultID = ""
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

func (p *Process) sendUIResponse(cmd protocol.CommandUiResponse) error {
	p.mu.Lock()
	_, pending := p.pending[cmd.RequestId]
	delete(p.pending, cmd.RequestId)
	p.mu.Unlock()

	answer, value := uiAnswer(cmd)
	if pending {
		resolution := protocol.UiResolutionAnswered
		var payload *map[string]interface{}
		if cmd.Action == protocol.UiResponseActionCancel {
			resolution = protocol.UiResolutionCancelled
			answer = map[string]interface{}{"cancelled": true}
			value = map[string]interface{}{"cancelled": true}
		}
		if answer != nil {
			payload = &answer
		}
		p.emit(protocol.EventUiResolved{
			ProtocolVersion: protocol.V1,
			SessionId:       p.sessionID,
			RequestId:       cmd.RequestId,
			Resolution:      resolution,
			Answer:          payload,
			Type:            protocol.EventTypeUiResolved,
		})
	}
	return p.write(outUiResponse{Type: "extension_ui_response", Id: cmd.RequestId, Value: value})
}

// uiAnswer normalizes the generated UiAnswer union into the shape OMP expects
// on the wire and the map shape workspace ui.resolved carries.
func uiAnswer(cmd protocol.CommandUiResponse) (map[string]interface{}, interface{}) {
	if cmd.Action == protocol.UiResponseActionCancel {
		return map[string]interface{}{"cancelled": true}, map[string]interface{}{"cancelled": true}
	}
	if cmd.Answer != nil {
		raw, err := cmd.Answer.MarshalJSON()
		if err == nil {
			var fields map[string]interface{}
			if json.Unmarshal(raw, &fields) == nil {
				switch {
				case fields["value"] != nil:
					return fields, fields["value"]
				case fields["confirmed"] != nil:
					return fields, fields["confirmed"]
				case fields["answers"] != nil:
					return fields, fields["answers"]
				case fields["cancelled"] != nil:
					return fields, fields
				}
			}
		}
	}
	if cmd.Value != nil {
		return *cmd.Value, *cmd.Value
	}
	return nil, nil
}
