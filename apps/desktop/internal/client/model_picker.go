package client

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// ModelPickerRole is a role a model holds in the harness picker.
type ModelPickerRole struct {
	Role  string `json:"role"`
	Label string `json:"label"`
	Auto  bool   `json:"auto"`
}

// ModelPickerRow is one model in the harness picker.
type ModelPickerRow struct {
	Provider      string            `json:"provider"`
	ID            string            `json:"id"`
	Name          string            `json:"name"`
	Role          string            `json:"role"`
	Roles         []ModelPickerRole `json:"roles"`
	Thinking      []string          `json:"thinking"`
	ThinkingLevel string            `json:"thinkingLevel"`
	OverContext   bool              `json:"overContext"`
	Current       bool              `json:"current"`
}

// ModelPickerResult is the ranked catalog returned by core.
type ModelPickerResult struct {
	Rows           []ModelPickerRow `json:"rows"`
	Recent         int              `json:"recent"`
	Total          int              `json:"total"`
	ThinkingLevels []string         `json:"thinkingLevels"`
	ThinkingLevel  string           `json:"thinkingLevel"`
	Auto           bool             `json:"auto"`
}

// ModelPicker asks core for the live harness model picker.
func (c *SocketClient) ModelPicker(ctx context.Context, query string, limit int) (ModelPickerResult, error) {
	var cmd protocol.Command
	id := fmt.Sprintf("model-picker-%d", c.nextID.Add(1))
	queryValue := query
	limitValue := limit
	if err := cmd.FromCommandModelPicker(protocol.CommandModelPicker{
		Id: id, ProtocolVersion: protocol.V1, SessionId: c.sessionID,
		Query: &queryValue, Limit: &limitValue, Type: protocol.CommandTypeModelPicker,
	}); err != nil {
		return ModelPickerResult{}, err
	}
	response, err := c.call(ctx, id, cmd)
	if err != nil {
		return ModelPickerResult{}, err
	}
	if !response.Ok || response.Result == nil {
		if response.Error != nil && response.Error.Message != "" {
			return ModelPickerResult{}, fmt.Errorf("client: model picker: %s", response.Error.Message)
		}
		return ModelPickerResult{}, errors.New("client: model picker failed")
	}
	raw, err := json.Marshal(response.Result)
	if err != nil {
		return ModelPickerResult{}, err
	}
	var result ModelPickerResult
	if err := json.Unmarshal(raw, &result); err != nil {
		return ModelPickerResult{}, err
	}
	return result, nil
}
