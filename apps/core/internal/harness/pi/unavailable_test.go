package pi

import (
	"context"
	"errors"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

func TestSpawnMissingBinaryIsUnavailable(t *testing.T) {
	adapter := New(Config{Binary: "odela-missing-pi-binary-for-test"})
	_, err := adapter.Spawn(context.Background(), harness.SpawnInput{SessionID: "test-session"})
	if !errors.Is(err, harness.ErrUnavailable) {
		t.Fatalf("expected ErrUnavailable, got %v", err)
	}
}
