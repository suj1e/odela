package session

import (
	"context"
	"fmt"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// ModelPicker asks the live harness for its ranked model catalog.
func (m *Manager) ModelPicker(ctx context.Context, cmd protocol.CommandModelPicker) (map[string]interface{}, error) {
	live, err := m.live(cmd.SessionId)
	if err != nil {
		return nil, err
	}
	process := live.processInstance()
	if process == nil {
		return nil, ErrProcessGone
	}
	picker, ok := process.(harness.ModelPicker)
	if !ok {
		return nil, fmt.Errorf("session: model picker unsupported by harness")
	}
	query := ""
	if cmd.Query != nil {
		query = *cmd.Query
	}
	limit := 100
	if cmd.Limit != nil {
		limit = min(max(*cmd.Limit, 1), 500)
	}
	result, err := picker.ModelPicker(ctx, query, limit)
	if err != nil {
		return nil, err
	}
	return modelPickerResultMap(result), nil
}

func modelPickerResultMap(result harness.ModelPickerResult) map[string]interface{} {
	rows := make([]map[string]interface{}, 0, len(result.Rows))
	for _, row := range result.Rows {
		roles := make([]map[string]interface{}, 0, len(row.Roles))
		for _, role := range row.Roles {
			roles = append(roles, map[string]interface{}{
				"role": role.Role, "label": role.Label, "auto": role.Auto,
			})
		}
		rows = append(rows, map[string]interface{}{
			"provider": row.Provider, "id": row.ID, "name": row.Name,
			"role": row.Role, "roles": roles, "thinking": row.Thinking,
			"thinkingLevel": row.ThinkingLevel,
			"overContext":   row.OverContext, "current": row.Current,
		})
	}
	return map[string]interface{}{
		"rows": rows, "recent": result.Recent, "total": result.Total,
		"thinkingLevels": result.ThinkingLevels, "thinkingLevel": result.ThinkingLevel,
		"auto": result.Auto,
	}
}
