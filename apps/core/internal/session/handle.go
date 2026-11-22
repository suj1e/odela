package session

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// ErrSessionNotFound is returned for commands that name an unknown session.
var ErrSessionNotFound = errors.New("session: not found")

// Handle executes one workspace command. It lets transport stay free of
// session logic and keeps the command switch in one place.
func (m *Manager) Handle(ctx context.Context, cmd protocol.Command) protocol.Response {
	disc, err := cmd.Discriminator()
	if err != nil {
		return failure("", protocol.ErrorCodeBadRequest, "command has no type", false)
	}
	switch disc {
	case string(protocol.CommandTypeSessionOpen):
		return m.handleOpen(ctx, cmd)
	case string(protocol.CommandTypeSessionList):
		value, err := cmd.AsCommandSessionList()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return success(value.Id, map[string]interface{}{"sessions": m.List(value.Cwd)})
	case string(protocol.CommandTypeSessionGet):
		value, err := cmd.AsCommandSessionGet()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		snapshot, ok := m.Snapshot(value.SessionId)
		if !ok {
			return failure(value.Id, protocol.ErrorCodeNotFound, "session not found", false)
		}
		return success(value.Id, map[string]interface{}{"snapshot": snapshot})
	case string(protocol.CommandTypeSessionRename):
		value, err := cmd.AsCommandSessionRename()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.Rename(ctx, value))
	case string(protocol.CommandTypeSessionApproval):
		value, err := cmd.AsCommandSessionApproval()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.SetApproval(ctx, value))
	case string(protocol.CommandTypeSessionDelete):
		value, err := cmd.AsCommandSessionDelete()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.Delete(ctx, value.SessionId))
	case string(protocol.CommandTypePredictWord):
		value, err := cmd.AsCommandPredictWord()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		suffix, err := m.PredictWord(ctx, value)
		if err != nil {
			return failure(value.Id, errorCode(err), err.Error(), false)
		}
		return success(value.Id, map[string]interface{}{"suffix": suffix})
	case string(protocol.CommandTypePrompt):
		value, err := cmd.AsCommandPrompt()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.Prompt(ctx, value))
	case string(protocol.CommandTypeAbort):
		value, err := cmd.AsCommandAbort()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.Abort(ctx, value))
	case string(protocol.CommandTypeSubagentMessages):
		value, err := cmd.AsCommandSubagentMessages()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		messages, nextByte, err := m.SubagentMessages(ctx, value)
		if err != nil {
			return failure(value.Id, errorCode(err), err.Error(), false)
		}
		return success(value.Id, map[string]interface{}{"messages": messages, "nextByte": nextByte})
	case string(protocol.CommandTypeUiResponse):
		value, err := cmd.AsCommandUiResponse()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.Respond(ctx, value))
	case string(protocol.CommandTypeModelSet):
		value, err := cmd.AsCommandModelSet()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.SetModel(ctx, value))
	case string(protocol.CommandTypeThinkingSet):
		value, err := cmd.AsCommandThinkingSet()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.SetThinking(ctx, value))
	default:
		return failure("", protocol.ErrorCodeBadRequest, fmt.Sprintf("unsupported command %q", disc), false)
	}
}

func (m *Manager) handleOpen(ctx context.Context, cmd protocol.Command) protocol.Response {
	value, err := cmd.AsCommandSessionOpen()
	if err != nil {
		return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
	}
	record, err := m.Open(ctx, value)
	if err != nil {
		return failure(value.Id, errorCode(err), err.Error(), retryable(err))
	}
	snapshot, _ := m.Snapshot(record.Id)
	return success(value.Id, map[string]interface{}{"session": record, "snapshot": snapshot})
}

func commandResult(id string, err error) protocol.Response {
	if err != nil {
		return failure(id, errorCode(err), err.Error(), retryable(err))
	}
	return success(id, nil)
}

func errorCode(err error) protocol.ErrorCode {
	switch {
	case errors.Is(err, ErrSessionNotFound):
		return protocol.ErrorCodeNotFound
	case errors.Is(err, harness.ErrUnknownAdapter):
		return protocol.ErrorCodeHarnessUnavailable
	case errors.Is(err, ErrProcessGone):
		return protocol.ErrorCodeHarnessUnavailable
	default:
		return protocol.ErrorCodeInternal
	}
}

func retryable(err error) bool {
	return errors.Is(err, ErrProcessGone) || errors.Is(err, harness.ErrUnknownAdapter)
}

func success(id string, result map[string]interface{}) protocol.Response {
	response := protocol.Response{
		Id:              id,
		Ok:              true,
		ProtocolVersion: protocol.V1,
	}
	if result != nil {
		response.Result = &result
	}
	return response
}

func failure(id string, code protocol.ErrorCode, message string, retryable bool) protocol.Response {
	return protocol.Response{
		Id:              id,
		Ok:              false,
		ProtocolVersion: protocol.V1,
		Error: &protocol.Error{
			Code:      code,
			Message:   message,
			Retryable: retryable,
		},
	}
}

// commandOf re-encodes a typed command into the generated union. The inputs
// are generated structs, so the only failure would be a programmer error.
func commandOf(value any) protocol.Command {
	payload, err := json.Marshal(value)
	if err != nil {
		return protocol.Command{}
	}
	var command protocol.Command
	if err := command.UnmarshalJSON(payload); err != nil {
		return protocol.Command{}
	}
	return command
}
