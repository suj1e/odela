package omp

import (
	"context"
	"encoding/json"
	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// outHostTool is one tool definition registered with OMP.
type outHostTool struct {
	Name        string                 `json:"name"`
	Description string                 `json:"description"`
	Parameters  map[string]interface{} `json:"parameters"`
}

type outSetHostTools struct {
	Type  string        `json:"type"`
	Id    string        `json:"id"`
	Tools []outHostTool `json:"tools"`
}

type outHostToolResult struct {
	Type   string `json:"type"`
	Id     string `json:"id"`
	Result struct {
		Content []protocol.HostContent `json:"content"`
	} `json:"result"`
	IsError bool `json:"isError,omitempty"`
}

var _ harness.HostToolResponder = (*Process)(nil)

// registerHostTools opts OMP into the host tool bridge. Empty definitions are
// a no-op so harnesses without host tools do not receive a useless frame.
func (p *Process) registerHostTools(ctx context.Context) error {
	if len(p.hostTools) == 0 {
		return nil
	}
	tools := make([]outHostTool, 0, len(p.hostTools))
	for _, tool := range p.hostTools {
		tools = append(tools, outHostTool{
			Name: tool.Name, Description: tool.Description, Parameters: tool.Parameters,
		})
	}
	if err := p.write(outSetHostTools{Type: "set_host_tools", Id: p.runID + "-host-tools", Tools: tools}); err != nil {
		return err
	}
	return nil
}

func (p *Process) handleHostToolRequest(frame *wireFrame) {
	var arguments map[string]interface{}
	if len(frame.Arguments) > 0 {
		if err := json.Unmarshal(frame.Arguments, &arguments); err != nil {
			return
		}
	}
	if arguments == nil {
		arguments = map[string]interface{}{}
	}
	p.emit(protocol.EventHostToolRequested{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Request: protocol.HostToolCall{
			RequestId: frame.Id,
			ToolName:  frame.ToolName,
			Arguments: arguments,
			Cwd:       p.cwd,
		},
		Type: protocol.EventTypeHostToolRequested,
	})
}

func (p *Process) handleHostToolCancel(frame *wireFrame) {
	p.emit(protocol.EventHostToolCancelled{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		RequestId:       frame.TargetId,
		Type:            protocol.EventTypeHostToolCancelled,
	})
}

// RespondHostTool returns one host tool output to OMP.
func (p *Process) RespondHostTool(ctx context.Context, cmd protocol.CommandHostToolResult) error {
	content := cmd.Content
	if content == nil {
		content = []protocol.HostContent{}
	}
	isError := cmd.IsError != nil && *cmd.IsError
	frame := outHostToolResult{Type: "host_tool_result", Id: cmd.RequestId, IsError: isError}
	frame.Result.Content = content
	return p.write(frame)
}
