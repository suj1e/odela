//go:build !windows

package control

import (
	"os"
	"path/filepath"
	"testing"
)

func testPaths(t *testing.T) Paths {
	t.Helper()
	dir, err := os.MkdirTemp("", "odela-ctl-")
	if err != nil {
		t.Fatalf("temp dir: %v", err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(dir) })
	return Paths{
		Socket: filepath.Join(dir, "control.sock"),
		Token:  filepath.Join(dir, "control.token"),
	}
}
