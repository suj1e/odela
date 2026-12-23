package hc

import (
	"os"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/fakehc"
)

func TestMain(m *testing.M) {
	if code, ok := fakehc.RunIfRequested(); ok {
		os.Exit(code)
	}
	if os.Getenv("ODELA_BOT_ID") == smokeEnvBotID && os.Getenv("ODELA_SOCKET") == smokeEnvSocket {
		_ = os.WriteFile("env.txt", []byte(os.Getenv("ODELA_BOT_ID")+"|"+os.Getenv("ODELA_SOCKET")), 0o644)
		os.Exit(0)
	}
	os.Exit(m.Run())
}
