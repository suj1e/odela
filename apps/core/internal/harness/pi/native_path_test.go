package pi

import (
	"path/filepath"
	"strings"
	"testing"
)

func TestNativeSessionPathUsesPiDefaultCwdDirectory(t *testing.T) {
	agentDir := t.TempDir()
	t.Setenv("PI_CODING_AGENT_DIR", agentDir)
	cwd := filepath.Join(t.TempDir(), "Project One")
	got := New(Config{}).NativeSessionPath(cwd, "s-test")
	if got == "" {
		t.Fatal("NativeSessionPath returned empty")
	}
	dir := filepath.Base(filepath.Dir(got))
	if !strings.HasPrefix(dir, "--") || !strings.HasSuffix(dir, "--") || strings.ContainsAny(dir[2:len(dir)-2], `/\:`) {
		t.Fatalf("cwd directory = %q, want Pi's encoded flat directory", dir)
	}
	if filepath.Base(got) != "s-test.jsonl" {
		t.Fatalf("file = %q, want s-test.jsonl", filepath.Base(got))
	}
	if filepath.Dir(filepath.Dir(filepath.Dir(got))) != agentDir {
		t.Fatalf("agent dir = %q, want %q", filepath.Dir(filepath.Dir(filepath.Dir(got))), agentDir)
	}
}
