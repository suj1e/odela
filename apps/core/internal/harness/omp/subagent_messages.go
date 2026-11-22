package omp

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

type subagentMessagesResult struct {
	Messages []omMessage `json:"messages"`
	NextByte int         `json:"nextByte"`
	Reset    bool        `json:"reset"`
	Err      error
}

// SubagentMessages asks OMP for one child transcript page.
func (p *Process) SubagentMessages(ctx context.Context, subagentID string, fromByte int) ([]protocol.Message, int, error) {
	id := fmt.Sprintf("subagent-messages-%d", time.Now().UnixNano())
	wait := make(chan subagentMessagesResult, 1)
	p.mu.Lock()
	if p.subagentPending == nil {
		p.subagentPending = make(map[string]chan subagentMessagesResult)
	}
	p.subagentPending[id] = wait
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.subagentPending, id)
		p.mu.Unlock()
	}()
	if err := p.write(outGetSubagentMessages{
		Type: "get_subagent_messages", Id: id, SubagentId: subagentID, FromByte: fromByte,
	}); err != nil {
		return nil, fromByte, err
	}
	select {
	case result := <-wait:
		if result.Err != nil {
			return nil, fromByte, result.Err
		}
		messages := make([]protocol.Message, 0, len(result.Messages))
		for index, message := range result.Messages {
			converted := transcriptMessage(p.sessionID, fmt.Sprintf("%s-%d", id, index), message)
			if converted != nil {
				messages = append(messages, *converted)
			}
		}
		return messages, result.NextByte, nil
	case <-ctx.Done():
		return nil, fromByte, ctx.Err()
	}
}

func (p *Process) finishSubagentMessages(frame *wireFrame) {
	p.mu.Lock()
	wait := p.subagentPending[frame.Id]
	delete(p.subagentPending, frame.Id)
	p.mu.Unlock()
	if wait == nil {
		return
	}
	if !frame.Success {
		wait <- subagentMessagesResult{Err: fmt.Errorf("omp: get_subagent_messages failed")}
		return
	}
	var result subagentMessagesResult
	if err := json.Unmarshal(frame.Data, &result); err != nil {
		result.Err = err
	}
	wait <- result
}
