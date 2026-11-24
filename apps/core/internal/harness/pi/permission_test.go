package pi

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

func TestValidateLaunchArgsRejectsReservedArguments(t *testing.T) {
	reserved := []string{
		"--mode",
		"--mode=rpc",
		"--session",
		"--session=/tmp/s.jsonl",
		"--session-dir",
		"--session-dir=/tmp/sessions",
		"--session-id",
		"--model",
		"--model=claude-sonnet",
		"--models",
		"--provider",
		"--provider=anthropic",
		"--extension",
		"--extension=/tmp/other.ts",
		"-e",
		"--no-extensions",
		"-ne",
		"--no-tools",
		"-nt",
		"--fork",
		"--fork=/tmp/source.jsonl",
		"--print",
		"-p",
		"--no-session",
		"--continue",
		"-c",
		"--resume",
		"-r",
	}
	for _, arg := range reserved {
		if err := validateLaunchArgs([]string{"--verbose", arg}); err == nil {
			t.Fatalf("validateLaunchArgs(%q) accepted a reserved flag", arg)
		}
	}
}

func TestValidateLaunchArgsAllowsBenignArguments(t *testing.T) {
	args := []string{"--verbose", "--offline", "--thinking=high", "--name", "demo"}
	if err := validateLaunchArgs(args); err != nil {
		t.Fatalf("benign args rejected: %v", err)
	}
}

func TestLaunchRejectsReservedConfigArgsBeforeStarting(t *testing.T) {
	adapter := New(Config{
		SessionDir: filepath.Join(t.TempDir(), "sessions"),
		Args:       []string{"--no-extensions"},
	})
	if _, err := adapter.launch(harness.SpawnInput{Cwd: t.TempDir()}); err == nil {
		t.Fatal("launch accepted --no-extensions")
	}
}

func TestLaunchInjectsPermissionExtensionAndRuntimeMode(t *testing.T) {
	root := t.TempDir()
	sessionDir := filepath.Join(root, "sessions")
	adapter := New(Config{
		SessionDir: sessionDir,
		Environment: map[string]string{
			"ODELA_TEST_VALUE": "yes",
			runtimeModeEnv:     "full-access",
		},
		Args: []string{"--verbose"},
	})
	spec, err := adapter.launch(harness.SpawnInput{
		Cwd:          root,
		ApprovalMode: "write",
	})
	if err != nil {
		t.Fatalf("launch: %v", err)
	}

	wantExtension := filepath.ToSlash(filepath.Join(root, permissionExtensionFilename))
	if spec.extensionPath != wantExtension {
		t.Fatalf("extension path = %q, want %q", spec.extensionPath, wantExtension)
	}
	if len(spec.args) < 2 || spec.args[len(spec.args)-2] != "--extension" || spec.args[len(spec.args)-1] != wantExtension {
		t.Fatalf("extension is not the final argument: %v", spec.args)
	}
	if !containsArg(spec.args, "--verbose") {
		t.Fatalf("benign config arg missing: %v", spec.args)
	}
	content, err := os.ReadFile(spec.extensionPath)
	if err != nil {
		t.Fatalf("read extension: %v", err)
	}
	if string(content) != permissionExtensionSource {
		t.Fatal("extension file does not match embedded source")
	}
	for _, marker := range []string{`pi.on("tool_call"`, "READ_ONLY_TOOLS", "FILE_CHANGE_TOOLS", "ctx.ui.confirm", `return { block: true, reason:`} {
		if !strings.Contains(string(content), marker) {
			t.Fatalf("extension source missing %q", marker)
		}
	}

	if got := envValue(t, spec.env, "ODELA_TEST_VALUE"); got != "yes" {
		t.Fatalf("environment override = %q, want yes", got)
	}
	if got := envValues(spec.env, runtimeModeEnv); len(got) != 1 || got[0] != runtimeAutoAcceptEdits {
		t.Fatalf("runtime modes = %v, want [%s]", got, runtimeAutoAcceptEdits)
	}
}

func TestLaunchRuntimeModeCannotBeOverriddenByEnvironment(t *testing.T) {
	adapter := New(Config{
		SessionDir: filepath.Join(t.TempDir(), "sessions"),
		Environment: map[string]string{
			runtimeModeEnv: "full-access",
		},
	})
	spec, err := adapter.launch(harness.SpawnInput{Cwd: t.TempDir()})
	if err != nil {
		t.Fatalf("launch: %v", err)
	}
	if got := envValues(spec.env, runtimeModeEnv); len(got) != 1 || got[0] != runtimeApprovalRequired {
		t.Fatalf("runtime modes = %v, want [%s]", got, runtimeApprovalRequired)
	}
}

func TestPiRuntimeModeMapping(t *testing.T) {
	tests := map[string]string{
		"":                       runtimeApprovalRequired,
		"always-ask":             runtimeApprovalRequired,
		"always-ask-cached":      runtimeApprovalRequired,
		"cached":                 runtimeApprovalRequired,
		"approval-required":      runtimeApprovalRequired,
		"write":                  runtimeAutoAcceptEdits,
		"auto":                   runtimeFullAccess,
		"yolo":                   runtimeFullAccess,
		"YOLO":                   runtimeFullAccess,
		"auto-accept-edits":      runtimeAutoAcceptEdits,
		"full-access":            runtimeFullAccess,
		"unknown-mode":           runtimeApprovalRequired,
		"  always-ask  ":         runtimeApprovalRequired,
		"always-ask-cached-mode": runtimeApprovalRequired,
	}
	for approvalMode, want := range tests {
		if got := piRuntimeMode(approvalMode); got != want {
			t.Fatalf("piRuntimeMode(%q) = %q, want %q", approvalMode, got, want)
		}
	}
}

func TestPermissionExtensionSourceUsesOnlyPiTypeImport(t *testing.T) {
	if !strings.Contains(permissionExtensionSource, `import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";`) {
		t.Fatal("extension does not import Pi's extension API type")
	}
	for _, forbidden := range []string{"from \"typebox\"", "@t3tools", "node:"} {
		if strings.Contains(permissionExtensionSource, forbidden) {
			t.Fatalf("extension depends on %q", forbidden)
		}
	}
	if !strings.Contains(permissionExtensionSource, "export default async function") {
		t.Fatal("extension has no default export")
	}
	if !strings.Contains(permissionExtensionSource, `const RUNTIME_MODE_ENV = "`+runtimeModeEnv+`";`) {
		t.Fatalf("extension does not read %s", runtimeModeEnv)
	}
}

func TestMaterializePermissionExtensionIsIdempotentAndRepairs(t *testing.T) {
	dir := t.TempDir()
	first, err := materializePermissionExtension(dir)
	if err != nil {
		t.Fatalf("materialize: %v", err)
	}
	second, err := materializePermissionExtension(dir)
	if err != nil {
		t.Fatalf("materialize again: %v", err)
	}
	if first != second {
		t.Fatalf("paths differ: %q vs %q", first, second)
	}
	if want := filepath.ToSlash(filepath.Join(dir, permissionExtensionFilename)); first != want {
		t.Fatalf("path = %q, want %q", first, want)
	}
	content, err := os.ReadFile(first)
	if err != nil {
		t.Fatalf("read extension: %v", err)
	}
	if string(content) != permissionExtensionSource {
		t.Fatal("extension content mismatch")
	}

	if err := os.WriteFile(first, []byte("stale"), 0o644); err != nil {
		t.Fatalf("make extension stale: %v", err)
	}
	if _, err := materializePermissionExtension(dir); err != nil {
		t.Fatalf("repair materialize: %v", err)
	}
	content, err = os.ReadFile(first)
	if err != nil {
		t.Fatalf("read repaired extension: %v", err)
	}
	if string(content) != permissionExtensionSource {
		t.Fatal("stale extension was not repaired")
	}
	staging, err := filepath.Glob(filepath.Join(dir, permissionExtensionFilename+".tmp-*"))
	if err != nil {
		t.Fatalf("glob staging files: %v", err)
	}
	if len(staging) != 0 {
		t.Fatalf("staging files left behind: %v", staging)
	}
}

func TestPermissionExtensionDirUsesSessionDirParent(t *testing.T) {
	root := t.TempDir()
	adapter := New(Config{SessionDir: filepath.Join(root, "nested", "sessions")})
	if got, want := permissionExtensionDir(adapter.config), filepath.Join(root, "nested"); got != want {
		t.Fatalf("extension dir = %q, want %q", got, want)
	}
	if got, want := permissionExtensionDir(Config{}), os.TempDir(); got != want {
		t.Fatalf("default extension dir = %q, want %q", got, want)
	}
}

func TestSessionArgsMatchesCwdUsesSession(t *testing.T) {
	dir := t.TempDir()
	sessionFile := writeSessionHeader(t, dir)
	adapter := New(Config{})
	args := adapter.sessionArgs(harness.SpawnInput{Cwd: dir, SessionFile: sessionFile})
	if strings.Join(args, " ") != strings.Join([]string{"--session", sessionFile}, " ") {
		t.Fatalf("args = %v, want --session", args)
	}
}

func TestSessionArgsWithoutHeaderUsesSession(t *testing.T) {
	dir := t.TempDir()
	sessionFile := filepath.Join(dir, "no-cwd.jsonl")
	if err := os.WriteFile(sessionFile, []byte(`{"type":"message","role":"user"}`+"\n"), 0o644); err != nil {
		t.Fatalf("write session: %v", err)
	}
	adapter := New(Config{})
	args := adapter.sessionArgs(harness.SpawnInput{Cwd: dir, SessionFile: sessionFile})
	if strings.Join(args, " ") != strings.Join([]string{"--session", sessionFile}, " ") {
		t.Fatalf("args = %v, want --session", args)
	}
}

func TestSessionArgsMissingFileUsesSession(t *testing.T) {
	adapter := New(Config{})
	missing := filepath.Join(t.TempDir(), "missing.jsonl")
	args := adapter.sessionArgs(harness.SpawnInput{Cwd: t.TempDir(), SessionFile: missing})
	if strings.Join(args, " ") != strings.Join([]string{"--session", missing}, " ") {
		t.Fatalf("args = %v, want --session", args)
	}
}

func TestSessionArgsCwdMismatchUsesFork(t *testing.T) {
	cwd := t.TempDir()
	oldCwd := t.TempDir()
	sessionFile := writeSessionHeader(t, oldCwd)
	adapter := New(Config{})
	args := adapter.sessionArgs(harness.SpawnInput{Cwd: cwd, SessionFile: sessionFile})
	if strings.Join(args, " ") != strings.Join([]string{"--fork", sessionFile}, " ") {
		t.Fatalf("args = %v, want --fork", args)
	}
}

func TestLaunchUsesForkAndOmitsSession(t *testing.T) {
	cwd := t.TempDir()
	oldCwd := t.TempDir()
	sessionFile := writeSessionHeader(t, oldCwd)
	adapter := New(Config{SessionDir: filepath.Join(t.TempDir(), "sessions")})
	spec, err := adapter.launch(harness.SpawnInput{Cwd: cwd, SessionFile: sessionFile})
	if err != nil {
		t.Fatalf("launch: %v", err)
	}
	if !containsArgAt(spec.args, "--fork", sessionFile) {
		t.Fatalf("args lack --fork %s: %v", sessionFile, spec.args)
	}
	if containsArg(spec.args, "--session") {
		t.Fatalf("args still contain --session: %v", spec.args)
	}
}

func TestSessionArgsCwdMatchIsCaseInsensitiveOnWindows(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("Windows path comparison")
	}
	dir := t.TempDir()
	sessionFile := writeSessionHeader(t, dir)
	adapter := New(Config{})
	args := adapter.sessionArgs(harness.SpawnInput{Cwd: strings.ToUpper(dir), SessionFile: sessionFile})
	if strings.Join(args, " ") != strings.Join([]string{"--session", sessionFile}, " ") {
		t.Fatalf("args = %v, want --session", args)
	}
}

func writeSessionHeader(t *testing.T, headerCwd string) string {
	t.Helper()
	dir := t.TempDir()
	path := filepath.Join(dir, "session.jsonl")
	header, err := json.Marshal(map[string]interface{}{
		"type":      "session",
		"version":   3,
		"id":        "session-test",
		"cwd":       headerCwd,
		"timestamp": "2026-01-01T00:00:00Z",
	})
	if err != nil {
		t.Fatalf("marshal header: %v", err)
	}
	body := string(header) + "\n" + `{"type":"message","role":"user"}` + "\n"
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatalf("write session: %v", err)
	}
	return path
}

func containsArg(args []string, want string) bool {
	for _, arg := range args {
		if arg == want {
			return true
		}
	}
	return false
}

func containsArgAt(args []string, flag, value string) bool {
	for index := 0; index+1 < len(args); index++ {
		if args[index] == flag && args[index+1] == value {
			return true
		}
	}
	return false
}

func envValue(t *testing.T, environment []string, key string) string {
	t.Helper()
	values := envValues(environment, key)
	if len(values) != 1 {
		t.Fatalf("environment key %q appears %d times", key, len(values))
	}
	return values[0]
}

func envValues(environment []string, key string) []string {
	var values []string
	for _, entry := range environment {
		entryKey, value, ok := strings.Cut(entry, "=")
		if ok && entryKey == key {
			values = append(values, value)
		}
	}
	return values
}
