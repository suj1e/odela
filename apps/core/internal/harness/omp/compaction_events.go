package omp

import (
	"encoding/json"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

type compactionResult struct {
	Summary              string `json:"summary"`
	FirstKeptEntryId     string `json:"firstKeptEntryId"`
	TokensBefore         int    `json:"tokensBefore"`
	TokensAfter          int    `json:"tokensAfter"`
	EstimatedTokensAfter int    `json:"estimatedTokensAfter"`
	Warning              string `json:"warning"`
}

func (p *Process) emitCompaction(frame *wireFrame, phase protocol.EventCompactionPhase) {
	compaction := protocol.Compaction{
		Reason:       stringPtr(strings.TrimSpace(frame.Reason)),
		Action:       stringPtr(strings.TrimSpace(frame.Action)),
		Aborted:      boolPtr(frame.Aborted),
		WillRetry:    boolPtr(frame.WillRetry),
		Skipped:      frame.Skipped,
		ErrorMessage: stringPtr(strings.TrimSpace(frame.ErrorMessage)),
	}
	if len(frame.Result) > 0 {
		var result compactionResult
		if json.Unmarshal(frame.Result, &result) == nil {
			compaction.Summary = stringPtr(result.Summary)
			compaction.FirstKeptEntryId = stringPtr(result.FirstKeptEntryId)
			compaction.TokensBefore = intPtr(result.TokensBefore)
			compaction.TokensAfter = intPtr(result.TokensAfter)
			compaction.EstimatedTokensAfter = intPtr(result.EstimatedTokensAfter)
			compaction.Warning = stringPtr(result.Warning)
		}
	}
	p.emit(protocol.EventCompaction{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Phase:           phase,
		Compaction:      compaction,
		Type:            protocol.EventTypeCompactionUpdated,
	})
}

func stringPtr(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}

func intPtr(value int) *int {
	if value == 0 {
		return nil
	}
	return &value
}

func boolPtr(value bool) *bool {
	if !value {
		return nil
	}
	return &value
}
