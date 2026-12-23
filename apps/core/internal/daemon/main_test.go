package daemon_test

import (
	"os"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/fakehc"
)

func TestMain(m *testing.M) {
	if code, ok := fakehc.RunIfRequested(); ok {
		os.Exit(code)
	}
	os.Exit(m.Run())
}
