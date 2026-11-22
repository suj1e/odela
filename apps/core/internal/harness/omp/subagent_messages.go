package omp

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

type subagentMessagesResult struct {
	Messages []omMessage `json:"messages"`
	NextByte int         `json:"nextByte"`
	Reset    bool        `json:"reset"`
	Err      error
}

// SubagentMessages asks OMP for one child transcript page. A native file path
// lets a resumed session read historical subagents that are no longer in OMP's
// in-memory registry.
func (p *Process) SubagentMessages(ctx context.Context, subagentID, sessionFile string, fromByte int) ([]protocol.Message, int, error) {
	if sessionFile != "" && p.allowedSubagentFile(sessionFile) {
		if messages, next, err := readSubagentTranscript(p.sessionID, sessionFile, fromByte); err == nil {
			return messages, next, nil
		}
	}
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
		message := "omp: get_subagent_messages failed"
		if len(frame.Error) > 0 {
			message += ": " + tail(string(frame.Error), 200)
		}
		wait <- subagentMessagesResult{Err: fmt.Errorf("%s", message)}
		return
	}
	var result subagentMessagesResult
	if err := json.Unmarshal(frame.Data, &result); err != nil {
		result.Err = err
	}
	wait <- result
}

func (p *Process) allowedSubagentFile(path string) bool {
	p.mu.Lock()
	native := p.nativeFile
	p.mu.Unlock()
	if native == "" {
		return false
	}
	rel, err := filepath.Rel(filepath.Dir(native), path)
	if err != nil || rel == "." || rel == ".." {
		return false
	}
	return !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

func readSubagentTranscript(sessionID, path string, fromByte int) ([]protocol.Message, int, error) {
	payload, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, fromByte, nil
		}
		return nil, fromByte, err
	}
	if fromByte < 0 || fromByte > len(payload) {
		fromByte = 0
	}
	chunk := payload[fromByte:]
	if last := bytes.LastIndexByte(chunk, '\n'); last >= 0 {
		chunk = chunk[:last+1]
	} else {
		chunk = nil
	}
	entries, err := parseNativeEntries(chunk)
	if err != nil {
		return nil, fromByte, err
	}
	messages := make([]protocol.Message, 0, len(entries))
	for index, entry := range entries {
		if entry.Type != "message" || entry.Message == nil {
			continue
		}
		id := entry.Id
		if id == "" {
			id = fmt.Sprintf("entry-%d", index)
		}
		if message := transcriptMessage(sessionID, id, *entry.Message); message != nil {
			messages = append(messages, *message)
		}
	}
	return messages, fromByte + len(chunk), nil
}
