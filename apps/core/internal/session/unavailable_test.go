package session

import (
	"fmt"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/protocol"
)

func TestErrorCodeMapsUnavailableHarness(t *testing.T) {
	err := fmt.Errorf("spawn: %w", harness.ErrUnavailable)
	if got := errorCode(err); got != protocol.ErrorCodeHarnessUnavailable {
		t.Fatalf("errorCode = %q, want %q", got, protocol.ErrorCodeHarnessUnavailable)
	}
}
