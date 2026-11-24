package pi

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// modelPickerReply is one get_available_models result handed to the caller
// waiting in ModelPicker. The buffered channel keeps a response that races the
// caller's context cancellation from blocking the frame loop.
type modelPickerReply struct {
	Result harness.ModelPickerResult
	Err    error
}

// modelPickerWait carries the caller's query and limit so filtering happens in
// finishModelPicker, where the response frame arrives.
type modelPickerWait struct {
	reply chan modelPickerReply
	query string
	limit int
}

type outGetAvailableModels struct {
	Type string `json:"type"`
	Id   string `json:"id"`
}

type availableModelsData struct {
	Models []piModel `json:"models"`
}

// piThinkingLevelOrder is Pi's full model thinking ladder. Pi reports support
// through thinkingLevelMap; levels absent from the map fall back to the
// provider default through "high", while "xhigh" and "max" require an
// explicit non-null mapping.
var piThinkingLevelOrder = []string{"off", "minimal", "low", "medium", "high", "xhigh", "max"}

var _ harness.ModelPicker = (*Process)(nil)

// ModelPicker implements harness.ModelPicker. Pi's get_available_models takes
// no query, so the catalog is filtered here by provider, id or name.
func (p *Process) ModelPicker(ctx context.Context, query string, limit int) (harness.ModelPickerResult, error) {
	wait := &modelPickerWait{
		reply: make(chan modelPickerReply, 1),
		query: query,
		limit: limit,
	}
	p.mu.Lock()
	p.modelPickerSeq++
	id := fmt.Sprintf("%s-models-%d", p.runID, p.modelPickerSeq)
	if p.modelPickerPending == nil {
		p.modelPickerPending = make(map[string]*modelPickerWait)
	}
	p.modelPickerPending[id] = wait
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.modelPickerPending, id)
		p.mu.Unlock()
	}()
	if err := p.write(outGetAvailableModels{Type: "get_available_models", Id: id}); err != nil {
		return harness.ModelPickerResult{}, err
	}
	select {
	case reply := <-wait.reply:
		return reply.Result, reply.Err
	case <-ctx.Done():
		return harness.ModelPickerResult{}, ctx.Err()
	}
}

// finishModelPicker resolves the pending request. A Pi failure becomes a
// workspace error and an error for the caller instead of a silent timeout.
func (p *Process) finishModelPicker(frame *wireFrame) {
	p.mu.Lock()
	wait := p.modelPickerPending[frame.Id]
	delete(p.modelPickerPending, frame.Id)
	p.mu.Unlock()

	if !frame.Success {
		p.commandFailed("get_available_models", frame.Error)
	}
	if wait == nil {
		// The caller already gave up; a failed request is still a real
		// workspace error, while a late success needs no event.
		return
	}
	if !frame.Success {
		wait.reply <- modelPickerReply{Err: fmt.Errorf("pi: get_available_models failed: %s", frameError(frame.Error))}
		return
	}
	var data availableModelsData
	if len(frame.Data) > 0 {
		if err := json.Unmarshal(frame.Data, &data); err != nil {
			message := "pi: get_available_models returned invalid data"
			p.emitError(protocol.ErrorCodeInternal, message, false, nil)
			wait.reply <- modelPickerReply{Err: fmt.Errorf("%s: %w", message, err)}
			return
		}
	}
	result := p.modelPickerResult(data.Models)
	result.Rows = filterModelRows(result.Rows, wait.query, wait.limit)
	wait.reply <- modelPickerReply{Result: result}
}

// modelPickerResult maps Pi models onto the workspace catalog. Pi exposes no
// role ranking, recents or auto selector, so those stay zero; Current comes
// from the live get_state model.
func (p *Process) modelPickerResult(models []piModel) harness.ModelPickerResult {
	p.mu.Lock()
	current := ""
	if p.state != nil && p.state.Model != nil {
		current = *p.state.Model
	}
	thinking := ""
	if p.state != nil && p.state.ThinkingLevel != nil {
		thinking = *p.state.ThinkingLevel
	}
	p.mu.Unlock()

	result := harness.ModelPickerResult{Total: len(models)}
	for _, model := range models {
		if model.Id == "" {
			continue
		}
		row := harness.ModelPickerRow{
			Provider:    model.Provider,
			ID:          model.Id,
			Name:        model.Name,
			Thinking:    modelThinkingLevels(&model),
			OverContext: false,
			Current:     modelIsCurrent(current, model),
		}
		if row.Name == "" {
			row.Name = model.Id
		}
		if row.Current {
			row.ThinkingLevel = thinking
			result.ThinkingLevels = append([]string(nil), row.Thinking...)
			result.ThinkingLevel = thinking
		}
		result.Rows = append(result.Rows, row)
	}
	if result.ThinkingLevel == "" {
		result.ThinkingLevel = thinking
	}
	return result
}

// modelThinkingLevels derives the supported ladder from the model's own
// thinkingLevelMap: null means unsupported, a missing key uses the provider
// default through "high", and "xhigh"/"max" need an explicit mapping.
func modelThinkingLevels(model *piModel) []string {
	levels := []string{"off"}
	if model == nil || !model.Reasoning {
		return levels
	}
	for _, level := range piThinkingLevelOrder[1:] {
		value, mapped := model.ThinkingLevelMap[level]
		if mapped {
			if value == nil {
				continue
			}
			levels = append(levels, level)
			continue
		}
		if level != "xhigh" && level != "max" {
			levels = append(levels, level)
		}
	}
	return levels
}

// modelIsCurrent compares the state ref with both provider/id and the bare id,
// because Pi's workspace model string keeps a slash-containing id unprefixed.
func modelIsCurrent(current string, model piModel) bool {
	if current == "" {
		return false
	}
	if current == model.Id {
		return true
	}
	return model.Provider != "" && current == model.Provider+"/"+model.Id
}

// filterModelRows matches provider, id and name case-insensitively and applies
// the caller's limit after filtering.
func filterModelRows(rows []harness.ModelPickerRow, query string, limit int) []harness.ModelPickerRow {
	query = strings.ToLower(strings.TrimSpace(query))
	filtered := make([]harness.ModelPickerRow, 0, len(rows))
	for _, row := range rows {
		if query != "" && !modelRowMatches(row, query) {
			continue
		}
		filtered = append(filtered, row)
		if limit > 0 && len(filtered) >= limit {
			break
		}
	}
	return filtered
}

func modelRowMatches(row harness.ModelPickerRow, query string) bool {
	ref := row.Provider + "/" + row.ID
	for _, field := range []string{row.Provider, row.ID, row.Name, ref} {
		if strings.Contains(strings.ToLower(field), query) {
			return true
		}
	}
	return false
}
