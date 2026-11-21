//go:build !windows

package control

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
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

func TestRunCLIRoundTrip(t *testing.T) {
	paths, fake := startTestServer(t)
	fake.SetResult(map[string]any{
		"panes": []any{
			map[string]any{"id": "chat", "kind": "chat", "title": "Chat", "focused": true, "visible": true},
		},
	})

	var stdout, stderr bytes.Buffer
	code := RunCLI([]string{"pane", "list", "--json"}, &stdout, &stderr, CLIOptions{Paths: &paths})
	if code != ExitOK {
		t.Fatalf("exit = %d, want 0 (stderr %q)", code, stderr.String())
	}
	var data map[string]any
	if err := json.Unmarshal(stdout.Bytes(), &data); err != nil {
		t.Fatalf("decode pane list: %v (output %q)", err, stdout.String())
	}
	panes, _ := data["panes"].([]any)
	if len(panes) != 1 {
		t.Fatalf("panes = %v, want 1", data["panes"])
	}
	if got := fake.Requests(); len(got) != 1 || got[0].Command != protocol.CommandPaneList {
		t.Fatalf("dispatched = %+v, want pane.list", got)
	}
}

func TestRunCLIBrowserContentStdin(t *testing.T) {
	paths, fake := startTestServer(t)
	fake.SetResult(map[string]any{})

	const html = "<h1>hello</h1>"
	var stdout, stderr bytes.Buffer
	code := RunCLI([]string{"browser", "content", "--stdin"}, &stdout, &stderr, CLIOptions{
		Paths: &paths,
		Stdin: strings.NewReader(html),
	})
	if code != ExitOK {
		t.Fatalf("exit = %d, want 0 (stderr %q)", code, stderr.String())
	}

	requests := fake.Requests()
	if len(requests) != 1 {
		t.Fatalf("dispatched %d requests, want 1", len(requests))
	}
	if requests[0].Command != protocol.CommandBrowserContent {
		t.Fatalf("command = %q, want %q", requests[0].Command, protocol.CommandBrowserContent)
	}
	if got := requests[0].Args["html"]; got != html {
		t.Fatalf("html = %v, want %q", got, html)
	}
	if got := requests[0].Args["stdin"]; got != true {
		t.Fatalf("stdin = %v, want true", got)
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

func TestRunCLIBrowserContentFile(t *testing.T) {
	paths, fake := startTestServer(t)
	fake.SetResult(map[string]any{})

	const file = "/tmp/page.html"
	var stdout, stderr bytes.Buffer
	code := RunCLI([]string{"browser", "content", "--file", file}, &stdout, &stderr, CLIOptions{
		Paths: &paths,
		Stdin: strings.NewReader("must not be read"),
	})
	if code != ExitOK {
		t.Fatalf("exit = %d, want 0 (stderr %q)", code, stderr.String())
	}

	requests := fake.Requests()
	if len(requests) != 1 {
		t.Fatalf("dispatched %d requests, want 1", len(requests))
	}
	if got := requests[0].Args["file"]; got != file {
		t.Fatalf("file = %v, want %q", got, file)
	}
	if _, ok := requests[0].Args["html"]; ok {
		t.Fatalf("file form sent html = %v, want none", requests[0].Args["html"])
	}
	if _, ok := requests[0].Args["stdin"]; ok {
		t.Fatalf("file form sent stdin = %v, want none", requests[0].Args["stdin"])
	}
}
