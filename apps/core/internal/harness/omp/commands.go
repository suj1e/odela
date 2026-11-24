package omp

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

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
		p.mu.Lock()
		fallback := p.modelProvider
		p.mu.Unlock()
		if provider == "" || provider == "auto" {
			if fallback == "" {
				return fmt.Errorf("omp: model must be provider/modelId, got %q", value.Model)
			}
			provider = fallback
			modelID = value.Model
		}
		if modelID == "" {
			return fmt.Errorf("omp: model must be provider/modelId, got %q", value.Model)
		}
		if err := p.write(outSetModel{
			Type: "set_model", Id: value.Id, Provider: provider, ModelID: modelID,
		}); err != nil {
			return err
		}
		p.rememberModel(provider + "/" + modelID)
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
		p.mu.Lock()
		p.configuredThinking = string(value.Level)
		p.mu.Unlock()
		p.rememberThinking(string(value.Level))
		return nil
	case string(protocol.CommandTypeQueueRemove):
		value, err := cmd.AsCommandQueueRemove()
		if err != nil {
			return err
		}
		return p.sendQueueRemove(value)
	case string(protocol.CommandTypeQueuePromote):
		value, err := cmd.AsCommandQueuePromote()
		if err != nil {
			return err
		}
		return p.sendQueuePromote(value)
	case string(protocol.CommandTypeBtwAsk):
		value, err := cmd.AsCommandBtwAsk()
		if err != nil {
			return err
		}
		return p.sendBtwAsk(value)
	case string(protocol.CommandTypeBtwCancel):
		value, err := cmd.AsCommandBtwCancel()
		if err != nil {
			return err
		}
		return p.sendBtwCancel(value)
	case string(protocol.CommandTypeBtwHistory):
		value, err := cmd.AsCommandBtwHistory()
		if err != nil {
			return err
		}
		return p.sendBtwHistory(value)
	case string(protocol.CommandTypeGoal):
		value, err := cmd.AsCommandGoal()
		if err != nil {
			return err
		}
		return p.sendGoal(value)
	default:
		return fmt.Errorf("%w: %s", ErrUnsupportedCommand, disc)
	}
}

func (p *Process) sendPrompt(cmd protocol.CommandPrompt) error {
	out := outPrompt{Type: "prompt", Id: cmd.Id, Message: cmd.Text}
	if cmd.StreamingBehavior != nil {
		// A streaming prompt joins the active run instead of starting a
		// turn; leaving the active prompt/turn state untouched keeps
		// turn_started and prompt_result correlation on the original turn.
		behavior := string(*cmd.StreamingBehavior)
		switch behavior {
		case string(protocol.PromptStreamingBehaviorSteer),
			string(protocol.PromptStreamingBehaviorFollowUp):
		default:
			return fmt.Errorf("omp: unsupported streamingBehavior %q", behavior)
		}
		out.StreamingBehavior = &behavior
	} else {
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
	}
	if cmd.Images != nil {
		for _, image := range *cmd.Images {
			out.Images = append(out.Images, outPromptImage{
				Type: "image", Data: image.Data, MimeType: image.MimeType, Detail: (*string)(image.Detail),
			})
		}
	}
	return p.write(out)
}

func (p *Process) sendQueueRemove(cmd protocol.CommandQueueRemove) error {
	if !cmd.Queue.Valid() {
		return fmt.Errorf("omp: unsupported queue %q", cmd.Queue)
	}
	return p.write(outRemoveQueuedMessage{
		Type: "remove_queued_message", Id: cmd.Id, Message: cmd.Message, Queue: string(cmd.Queue),
	})
}

func (p *Process) sendQueuePromote(cmd protocol.CommandQueuePromote) error {
	return p.write(outPromoteQueuedMessage{
		Type: "promote_queued_message", Id: cmd.Id, Message: cmd.Message,
	})
}

func (p *Process) sendAbort(cmd protocol.CommandAbort) error {
	p.mu.Lock()
	p.aborting = true
	p.mu.Unlock()
	return p.write(outAbort{Type: "abort", Id: cmd.Id})
}

func (p *Process) sendUIResponse(cmd protocol.CommandUiResponse) error {
	p.mu.Lock()
	delete(p.pending, cmd.RequestId)
	p.mu.Unlock()

	answer, value := uiAnswer(cmd)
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
	// Answer the client even when the harness no longer remembers the request:
	// a cached card must not stay "submitted" forever. The harness write below
	// is still best-effort and harmless after its own timeout.
	p.emit(protocol.EventUiResolved{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		RequestId:       cmd.RequestId,
		Resolution:      resolution,
		Answer:          payload,
		Type:            protocol.EventTypeUiResolved,
	})
	return p.write(uiResponseFrame(cmd, answer, value))
}

// uiResponseFrame keeps OMP's payload variants distinct: confirm expects
// `confirmed`, cancellation expects `cancelled`, and value dialogs expect
// `value`. Sending a boolean as `value` leaves an approval pending forever.
func uiResponseFrame(cmd protocol.CommandUiResponse, answer map[string]interface{}, value interface{}) outUiResponse {
	frame := outUiResponse{Type: "extension_ui_response", Id: cmd.RequestId}
	if cmd.Action == protocol.UiResponseActionCancel {
		cancelled := true
		frame.Cancelled = &cancelled
		return frame
	}
	if answer != nil {
		if confirmed, ok := answer["confirmed"].(bool); ok {
			frame.Confirmed = &confirmed
			return frame
		}
		if cancelled, ok := answer["cancelled"].(bool); ok && cancelled {
			frame.Cancelled = &cancelled
			return frame
		}
		if data, ok := answer["data"]; ok {
			frame.Data = data
			return frame
		}
	}
	frame.Value = value
	return frame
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
				case fields["data"] != nil:
					return fields, fields["data"]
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

// splitModelRef splits the workspace's single model string into the pair
// OMP expects. Provider names never contain a slash; model ids may.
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
