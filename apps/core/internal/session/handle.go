package session

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"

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
	case string(protocol.CommandTypeHarnessList):
		value, err := cmd.AsCommandHarnessList()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return success(value.Id, map[string]interface{}{"harnesses": m.Harnesses(ctx)})
	case string(protocol.CommandTypeWorkspaceDirs):
		value, err := cmd.AsCommandWorkspaceDirs()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		path := ""
		if value.Path != nil {
			path = *value.Path
		}
		list, err := m.Directories(path)
		if err != nil {
			return failure(value.Id, protocol.ErrorCodeNotFound, err.Error(), false)
		}
		return success(value.Id, map[string]interface{}{
			"path":    list.Path,
			"parent":  list.Parent,
			"entries": list.Entries,
		})
	case string(protocol.CommandTypeWorkspaceMkdir):
		value, err := cmd.AsCommandWorkspaceMkdir()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		path, err := m.CreateDirectory(value.Path, value.Name)
		if err != nil {
			code := protocol.ErrorCodeInternal
			switch {
			case errors.Is(err, ErrInvalidFolderName):
				code = protocol.ErrorCodeBadRequest
			case errors.Is(err, ErrFolderExists):
				code = protocol.ErrorCodeConflict
			case errors.Is(err, os.ErrNotExist):
				code = protocol.ErrorCodeNotFound
			}
			return failure(value.Id, code, err.Error(), false)
		}
		return success(value.Id, map[string]interface{}{"path": path})
	case string(protocol.CommandTypeSessionRefresh):
		value, err := cmd.AsCommandSessionRefresh()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		snapshot, err := m.Refresh(ctx, value.SessionId)
		if err != nil {
			return failure(value.Id, errorCode(err), err.Error(), retryable(err))
		}
		return success(value.Id, map[string]interface{}{"snapshot": snapshot})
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
	case string(protocol.CommandTypeSessionSeen):
		value, err := cmd.AsCommandSessionSeen()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.MarkSeen(value.SessionId, value.CompletionSeq))
	case string(protocol.CommandTypeSessionApproval):
		value, err := cmd.AsCommandSessionApproval()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.SetApproval(ctx, value))
	case string(protocol.CommandTypeSessionArchive):
		value, err := cmd.AsCommandSessionArchive()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.Archive(value.SessionId))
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
	case string(protocol.CommandTypeModelPicker):
		value, err := cmd.AsCommandModelPicker()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		result, err := m.ModelPicker(ctx, value)
		if err != nil {
			return failure(value.Id, errorCode(err), err.Error(), false)
		}
		return success(value.Id, result)
	case string(protocol.CommandTypeThinkingSet):
		value, err := cmd.AsCommandThinkingSet()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.SetThinking(ctx, value))
	case string(protocol.CommandTypeQueueRemove):
		value, err := cmd.AsCommandQueueRemove()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.RemoveQueuedMessage(ctx, value))
	case string(protocol.CommandTypeQueuePromote):
		value, err := cmd.AsCommandQueuePromote()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.PromoteQueuedMessage(ctx, value))
	case string(protocol.CommandTypeQueueClear):
		value, err := cmd.AsCommandQueueClear()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.ClearQueuedMessages(ctx, value))
	case string(protocol.CommandTypeBtwAsk):
		value, err := cmd.AsCommandBtwAsk()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.BtwAsk(ctx, value))
	case string(protocol.CommandTypeBtwCancel):
		value, err := cmd.AsCommandBtwCancel()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.BtwCancel(ctx, value))
	case string(protocol.CommandTypeBtwHistory):
		value, err := cmd.AsCommandBtwHistory()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.BtwHistory(ctx, value))
	case string(protocol.CommandTypeGoal):
		value, err := cmd.AsCommandGoal()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.Goal(ctx, value))
	case string(protocol.CommandTypeAuthProviders):
		value, err := cmd.AsCommandAuthProviders()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		result, err := m.AuthProviders(ctx, value)
		if err != nil {
			return failure(value.Id, errorCode(err), err.Error(), retryable(err))
		}
		return success(value.Id, result)
	case string(protocol.CommandTypeAuthLogin):
		value, err := cmd.AsCommandAuthLogin()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.AuthLogin(ctx, value))
	case string(protocol.CommandTypeAuthAccounts):
		value, err := cmd.AsCommandAuthAccounts()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		result, err := m.AuthAccounts(ctx, value)
		if err != nil {
			return failure(value.Id, errorCode(err), err.Error(), retryable(err))
		}
		return success(value.Id, result)
	case string(protocol.CommandTypeAuthLogout):
		value, err := cmd.AsCommandAuthLogout()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.AuthLogout(ctx, value))
	case string(protocol.CommandTypeSessionEntries):
		value, err := cmd.AsCommandSessionEntries()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		result, err := m.SessionEntries(ctx, value)
		if err != nil {
			return failure(value.Id, errorCode(err), err.Error(), retryable(err))
		}
		return success(value.Id, result)
	case string(protocol.CommandTypeSessionTree):
		value, err := cmd.AsCommandSessionTree()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		result, err := m.SessionTree(ctx, value)
		if err != nil {
			return failure(value.Id, errorCode(err), err.Error(), retryable(err))
		}
		return success(value.Id, result)
	case string(protocol.CommandTypeSessionBranch):
		value, err := cmd.AsCommandSessionBranch()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.SessionBranch(ctx, value))
	case string(protocol.CommandTypeSessionFork):
		value, err := cmd.AsCommandSessionFork()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.SessionFork(ctx, value))
	case string(protocol.CommandTypeSessionNavigate):
		value, err := cmd.AsCommandSessionNavigate()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.SessionNavigate(ctx, value))
	case string(protocol.CommandTypeSessionLabel):
		value, err := cmd.AsCommandSessionLabel()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.SessionLabel(ctx, value))
	case string(protocol.CommandTypeHostToolResult):
		value, err := cmd.AsCommandHostToolResult()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		if err := m.HostToolResult(ctx, value); err != nil {
			return failure(value.Id, errorCode(err), err.Error(), retryable(err))
		}
		return success(value.Id, nil)
	case string(protocol.CommandTypeHostUriResult):
		value, err := cmd.AsCommandHostUriResult()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		if err := m.HostURIResult(ctx, value); err != nil {
			return failure(value.Id, errorCode(err), err.Error(), retryable(err))
		}
		return success(value.Id, nil)
	case string(protocol.CommandTypeSessionTodos):
		value, err := cmd.AsCommandSessionTodos()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		if err := m.SetTodos(ctx, value); err != nil {
			return failure(value.Id, errorCode(err), err.Error(), retryable(err))
		}
		return success(value.Id, nil)
	case string(protocol.CommandTypeSubagentControl):
		value, err := cmd.AsCommandSubagentControl()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		if err := m.SubagentControl(ctx, value); err != nil {
			return failure(value.Id, errorCode(err), err.Error(), retryable(err))
		}
		return success(value.Id, nil)
	case string(protocol.CommandTypeSessionShell):
		value, err := cmd.AsCommandSessionShell()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		result, err := m.SessionShell(ctx, value)
		if err != nil {
			return failure(value.Id, errorCode(err), err.Error(), retryable(err))
		}
		return success(value.Id, result)
	case string(protocol.CommandTypeSessionQuery):
		value, err := cmd.AsCommandSessionQuery()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		result, err := m.SessionQuery(ctx, value)
		if err != nil {
			return failure(value.Id, errorCode(err), err.Error(), retryable(err))
		}
		return success(value.Id, result)
	case string(protocol.CommandTypeSessionControl):
		value, err := cmd.AsCommandSessionControl()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.SessionControl(ctx, value))
	case string(protocol.CommandTypeSessionCompact):
		value, err := cmd.AsCommandSessionCompact()
		if err != nil {
			return failure("", protocol.ErrorCodeBadRequest, err.Error(), false)
		}
		return commandResult(value.Id, m.Compact(ctx, value))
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
	case errors.Is(err, harness.ErrUnknownAdapter), errors.Is(err, harness.ErrUnavailable):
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
