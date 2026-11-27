//go:build !windows

package control

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/cli/internal/protocol"
)

func TestRunCLINotRunningExit2(t *testing.T) {
	paths := testPaths(t)
	var stdout, stderr bytes.Buffer
	code := RunCLI([]string{"pane", "list"}, &stdout, &stderr, CLIOptions{Paths: &paths})
	if code != ExitNotRunning {
		t.Fatalf("exit = %d, want %d (stderr %q)", code, ExitNotRunning, stderr.String())
	}
}

func TestRunCLIInvalidArgumentExit3(t *testing.T) {
	var stdout, stderr bytes.Buffer
	code := RunCLI([]string{"pane", "open"}, &stdout, &stderr, CLIOptions{})
	if code != ExitInvalidArgument {
		t.Fatalf("exit = %d, want %d", code, ExitInvalidArgument)
	}
}

func TestRunCLIStatusOffline(t *testing.T) {
	paths := testPaths(t)
	var stdout, stderr bytes.Buffer
	code := RunCLI([]string{"status", "--json"}, &stdout, &stderr, CLIOptions{Paths: &paths})
	if code != ExitOK {
		t.Fatalf("exit = %d, want 0 (stderr %q)", code, stderr.String())
	}
	var status map[string]any
	if err := json.Unmarshal(stdout.Bytes(), &status); err != nil {
		t.Fatalf("decode status: %v (output %q)", err, stdout.String())
	}
	app, _ := status["app"].(map[string]any)
	if app["running"] != false {
		t.Fatalf("status app.running = %v, want false", app["running"])
	}
}

func TestRunCLISkillsJSON(t *testing.T) {
	paths := testPaths(t)
	var stdout, stderr bytes.Buffer
	code := RunCLI([]string{"--skills", "--json"}, &stdout, &stderr, CLIOptions{Paths: &paths, Version: "9.9.9"})
	if code != ExitOK {
		t.Fatalf("exit = %d, want 0 (stderr %q)", code, stderr.String())
	}
	var manifest protocol.SkillsManifest
	if err := json.Unmarshal(stdout.Bytes(), &manifest); err != nil {
		t.Fatalf("decode manifest: %v (output %q)", err, stdout.String())
	}
	if manifest.SchemaVersion != protocol.SkillsSchemaVersionV1 {
		t.Errorf("schemaVersion = %q", manifest.SchemaVersion)
	}
	if manifest.AppVersion != "9.9.9" {
		t.Errorf("appVersion = %q, want 9.9.9", manifest.AppVersion)
	}
	if manifest.Running {
		t.Error("running = true without a server")
	}
	if len(manifest.Commands) != 28 {
		t.Errorf("commands = %d, want 28", len(manifest.Commands))
	}
}

func TestRunCLIBrowserContentRejectsEmptyStdin(t *testing.T) {
	paths := testPaths(t)
	var stdout, stderr bytes.Buffer
	code := RunCLI([]string{"browser", "content", "--stdin"}, &stdout, &stderr, CLIOptions{
		Paths: &paths,
		Stdin: strings.NewReader("  \n\t"),
	})
	if code != ExitInvalidArgument {
		t.Fatalf("exit = %d, want %d (stderr %q)", code, ExitInvalidArgument, stderr.String())
	}
}


