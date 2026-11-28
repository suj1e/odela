package pi

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

type queryResult struct {
	data map[string]interface{}
	err  error
}

type outQuery struct {
	Type        string  `json:"type"`
	Id          string  `json:"id"`
	OutputPath  *string `json:"outputPath,omitempty"`
	SessionPath *string `json:"sessionPath,omitempty"`
	Cursor      *string `json:"cursor,omitempty"`
	Limit       *int    `json:"limit,omitempty"`
}

func (p *Process) SessionQuery(ctx context.Context, cmd protocol.CommandSessionQuery) (map[string]interface{}, error) {
	p.mu.Lock()
	p.querySeq++
	id := fmt.Sprintf("query-%s-%d", p.runID, p.querySeq)
	if p.queryPending == nil {
		p.queryPending = make(map[string]chan queryResult)
	}
	wait := make(chan queryResult, 1)
	p.queryPending[id] = wait
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.queryPending, id)
		p.mu.Unlock()
	}()

	out := outQuery{Id: id}
	switch cmd.Op {
	case protocol.SessionQueryStats:
		out.Type = "get_session_stats"
	case protocol.SessionQueryExport:
		out.Type = "export_html"
		out.OutputPath = cmd.OutputPath
	case protocol.SessionQueryMessages:
		out.Type = "get_messages"
		out.Cursor = cmd.Cursor
		out.Limit = cmd.Limit
	case protocol.SessionQuerySwitch:
		out.Type = "switch_session"
		out.SessionPath = cmd.SessionPath
	case protocol.SessionQueryLastAssistantText:
		out.Type = "get_last_assistant_text"
	case protocol.SessionQueryBranchMessages:
		out.Type = "get_fork_messages"
	case protocol.SessionQuerySubagents:
		return nil, ErrUnsupportedCommand
	default:
		return nil, ErrUnsupportedCommand
	}
	if err := p.write(out); err != nil {
		return nil, err
	}
	select {
	case result := <-wait:
		return result.data, result.err
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func (p *Process) finishQueryResponse(frame *wireFrame) bool {
	p.mu.Lock()
	wait, ok := p.queryPending[frame.Id]
	if ok {
		delete(p.queryPending, frame.Id)
	}
	p.mu.Unlock()
	if !ok {
		return false
	}
	if frame.Command == "get_session_stats" && frame.Success {
		p.applySessionStats(frame.Data)
	}
	if !frame.Success {
		message := "Pi session query failed"
		if detail := frameError(frame.Error); detail != "" {
			message += ": " + detail
		}
		wait <- queryResult{err: fmt.Errorf("%s", message)}
		return true
	}
	data := make(map[string]interface{})
	if len(frame.Data) > 0 {
		if frame.Data[0] == '[' {
			var list []interface{}
			if json.Unmarshal(frame.Data, &list) != nil {
				wait <- queryResult{err: fmt.Errorf("pi: invalid query response")}
				return true
			}
			data["messages"] = list
		} else if err := json.Unmarshal(frame.Data, &data); err != nil {
			wait <- queryResult{err: err}
			return true
		}
	}
	wait <- queryResult{data: data}
	return true
}
