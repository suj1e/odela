package pi

import (
	"os"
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

func TestLaunchRefusesCwdMismatch(t *testing.T) {
	root := t.TempDir()
	sessionDir := t.TempDir()
	path := filepath.Join(sessionDir, "session.jsonl")
	if err := os.WriteFile(path, []byte(`{"id":"pi-session","cwd":"`+filepath.ToSlash(root)+`"}`+"\n"), 0o600); err != nil {
		t.Fatalf("write session: %v", err)
	}
	adapter := New(Config{})
	_, err := adapter.launch(harness.SpawnInput{
		Cwd:         t.TempDir(),
		SessionFile: path,
	})
	if err == nil || !strings.Contains(err.Error(), "refusing to fork") {
		t.Fatalf("launch error = %v, want explicit cwd mismatch", err)
	}
}

func TestLaunchPrefersNativeSessionID(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "renamed.jsonl")
	if err := os.WriteFile(path, []byte(`{"id":"pi-session","cwd":"`+filepath.ToSlash(dir)+`"}`+"\n"), 0o600); err != nil {
		t.Fatalf("write session: %v", err)
	}
	adapter := New(Config{SessionDir: dir})
	spec, err := adapter.launch(harness.SpawnInput{Cwd: dir, SessionFile: path})
	if err != nil {
		t.Fatalf("launch: %v", err)
	}
	for i, arg := range spec.args {
		if arg == "--session" && i+1 < len(spec.args) && spec.args[i+1] == "pi-session" {
			return
		}
	}
	t.Fatalf("args = %v, want --session pi-session", spec.args)
}
