package omp

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

type queryResult struct {
	data map[string]interface{}
	err  error
}

type outQuery struct {
	Type               string  `json:"type"`
	Id                 string  `json:"id"`
	OutputPath         *string `json:"outputPath,omitempty"`
	CustomInstructions *string `json:"customInstructions,omitempty"`
	SessionPath        *string `json:"sessionPath,omitempty"`
	Cursor             *string `json:"cursor,omitempty"`
	Limit              *int    `json:"limit,omitempty"`
	Message            *string `json:"message,omitempty"`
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
	case protocol.SessionQueryContext:
		p.mu.Lock()
		if p.contextQueryID != "" {
			p.mu.Unlock()
			return nil, fmt.Errorf("omp: context query already in progress")
		}
		p.contextQueryID = id
		p.contextQueryText = ""
		p.mu.Unlock()
		defer func() {
			p.mu.Lock()
			if p.contextQueryID == id {
				p.contextQueryID = ""
				p.contextQueryText = ""
			}
			p.mu.Unlock()
		}()
		message := "/context"
		out.Type = "prompt"
		out.Message = &message
	case protocol.SessionQueryExport:
		out.Type = "export_html"
		out.OutputPath = cmd.OutputPath
	case protocol.SessionQueryHandoff:
		out.Type = "handoff"
		out.CustomInstructions = cmd.CustomInstructions
	case protocol.SessionQueryMessages:
		out.Type = "get_messages_page"
		out.Cursor = cmd.Cursor
		out.Limit = cmd.Limit
	case protocol.SessionQuerySwitch:
		out.Type = "switch_session"
		out.SessionPath = cmd.SessionPath
	case protocol.SessionQueryLastAssistantText:
		out.Type = "get_last_assistant_text"
	case protocol.SessionQueryBranchMessages:
		out.Type = "get_branch_messages"
	case protocol.SessionQuerySubagents:
		return p.subagentSnapshot(ctx)
	default:
		return nil, fmt.Errorf("omp: unsupported session query %q", cmd.Op)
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

func (p *Process) subagentSnapshot(ctx context.Context) (map[string]interface{}, error) {
	subagents, err := p.Subagents(ctx)
	if err != nil {
		return nil, err
	}
	return map[string]interface{}{"subagents": subagents}, nil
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
	if !frame.Success {
		message := "OMP session query failed"
		if detail := responseErrorMessage(frame.Error); detail != "" {
			message += ": " + detail
		}
		wait <- queryResult{err: fmt.Errorf("%s", message)}
		return true
	}
	data := make(map[string]interface{})
	if len(frame.Data) > 0 {
		if err := json.Unmarshal(frame.Data, &data); err != nil {
			wait <- queryResult{err: err}
			return true
		}
	}
	p.mu.Lock()
	if frame.Id == p.contextQueryID {
		if strings.TrimSpace(p.contextQueryText) != "" {
			data["text"] = p.contextQueryText
		}
		p.contextQueryID = ""
		p.contextQueryText = ""
	}
	p.mu.Unlock()
	wait <- queryResult{data: data}
	return true
}
