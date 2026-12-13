package session

import (
	"context"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// readAdapterHistory prefers the adapter's full history. Adapters that cannot
// rebuild tools still restore transcript messages.
func readAdapterHistory(
	ctx context.Context,
	adapter harness.Adapter,
	record protocol.Session,
) (harness.History, error) {
	if reader, ok := adapter.(harness.HistoryReader); ok {
		return reader.ReadHistory(ctx, record)
	}
	messages, err := adapter.ReadTranscript(ctx, record)
	return harness.History{Messages: messages}, err
}
