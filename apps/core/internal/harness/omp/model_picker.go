package omp

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

type modelPickerResult struct {
	Result harness.ModelPickerResult
	Err    error
}

type outGetModelPicker struct {
	Type  string `json:"type"`
	Id    string `json:"id"`
	Query string `json:"query,omitempty"`
	Limit int    `json:"limit,omitempty"`
}

type modelPickerData struct {
	Rows []struct {
		Provider string `json:"provider"`
		Id       string `json:"id"`
		Name     string `json:"name"`
		Role     string `json:"role"`
		Roles    []struct {
			Role  string `json:"role"`
			Label string `json:"label"`
			Auto  bool   `json:"auto"`
		} `json:"roles"`
		Thinking      []string `json:"thinking"`
		ThinkingLevel string   `json:"thinkingLevel"`
		OverContext   bool     `json:"overContext"`
		Current       bool     `json:"current"`
	} `json:"rows"`
	Recent int `json:"recent"`
	Total  int `json:"total"`
}

// ModelPicker asks OMP for the same ranked rows its own model picker shows.
func (p *Process) ModelPicker(ctx context.Context, query string, limit int) (harness.ModelPickerResult, error) {
	id := fmt.Sprintf("model-picker-%d", time.Now().UnixNano())
	wait := make(chan modelPickerResult, 1)
	p.mu.Lock()
	if p.modelPickerPending == nil {
		p.modelPickerPending = make(map[string]chan modelPickerResult)
	}
	p.modelPickerPending[id] = wait
	p.mu.Unlock()
	defer func() {
		p.mu.Lock()
		delete(p.modelPickerPending, id)
		p.mu.Unlock()
	}()
	if err := p.write(outGetModelPicker{
		Type: "get_model_picker", Id: id, Query: query, Limit: limit,
	}); err != nil {
		return harness.ModelPickerResult{}, err
	}
	select {
	case result := <-wait:
		return result.Result, result.Err
	case <-ctx.Done():
		return harness.ModelPickerResult{}, ctx.Err()
	}
}

func (p *Process) finishModelPicker(frame *wireFrame) {
	p.mu.Lock()
	wait := p.modelPickerPending[frame.Id]
	delete(p.modelPickerPending, frame.Id)
	p.mu.Unlock()
	if wait == nil {
		return
	}
	if !frame.Success {
		message := "omp: get_model_picker failed"
		if len(frame.Error) > 0 {
			message += ": " + tail(string(frame.Error), 200)
		}
		wait <- modelPickerResult{Err: fmt.Errorf("%s", message)}
		return
	}
	var data modelPickerData
	if err := json.Unmarshal(frame.Data, &data); err != nil {
		wait <- modelPickerResult{Err: err}
		return
	}
	result := harness.ModelPickerResult{Recent: data.Recent, Total: data.Total}
	for _, raw := range data.Rows {
		row := harness.ModelPickerRow{
			Provider: raw.Provider, ID: raw.Id, Name: raw.Name, Role: raw.Role,
			Thinking: raw.Thinking, ThinkingLevel: raw.ThinkingLevel,
			OverContext: raw.OverContext, Current: raw.Current,
		}
		for _, role := range raw.Roles {
			row.Roles = append(row.Roles, harness.ModelPickerRole{
				Role: role.Role, Label: role.Label, Auto: role.Auto,
			})
		}
		result.Rows = append(result.Rows, row)
		if row.Current {
			result.ThinkingLevels = append([]string(nil), row.Thinking...)
			result.ThinkingLevel = row.ThinkingLevel
		}
	}
	p.mu.Lock()
	configured := p.configuredThinking
	if result.ThinkingLevel == "" && p.state != nil && p.state.ThinkingLevel != nil {
		result.ThinkingLevel = *p.state.ThinkingLevel
	}
	p.mu.Unlock()
	result.Auto = configured == "auto"
	wait <- modelPickerResult{Result: result}
}
