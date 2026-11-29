package pi

import (
	"path/filepath"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

func TestLaunchUsesStandardPiWithoutPermissionExtension(t *testing.T) {
	adapter := New(Config{
		SessionDir: filepath.Join(t.TempDir(), "sessions"),
		Environment: map[string]string{
			"ODELA_TEST_VALUE": "yes",
		},
	})
	spec, err := adapter.launch(harness.SpawnInput{
		Cwd:          t.TempDir(),
		Model:        "claude-sonnet",
		ApprovalMode: "always-ask",
	})
	if err != nil {
		t.Fatalf("launch: %v", err)
	}
	if spec.args[0] != "--mode" || spec.args[1] != "rpc" {
		t.Fatalf("args = %v, want rpc mode", spec.args)
	}
	for _, arg := range spec.args {
		if arg == "--extension" || arg == "-e" {
			t.Fatalf("standard Pi launch injected an extension: %v", spec.args)
		}
	}
	for _, entry := range spec.env {
		if strings.HasPrefix(entry, "ODELA_PI_RUNTIME_MODE=") {
			t.Fatalf("standard Pi launch set an odela permission mode: %s", entry)
		}
		if entry == "ODELA_TEST_VALUE=yes" {
			return
		}
	}
	t.Fatal("configured environment was not preserved")
}

func TestValidateLaunchArgsAllowsUserExtensions(t *testing.T) {
	if err := validateLaunchArgs([]string{"--extension", "/tmp/custom.ts", "--no-extensions"}); err != nil {
		t.Fatalf("standard Pi extension args rejected: %v", err)
	}
}
