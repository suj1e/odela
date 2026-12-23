//go:build !windows

package hidewindow

import (
	"os/exec"
	"testing"
)

func TestApplyNoopOutsideWindows(t *testing.T) {
	cmd := &exec.Cmd{}
	Apply(cmd)
	if cmd.SysProcAttr != nil {
		t.Fatalf("unexpected SysProcAttr: %+v", cmd.SysProcAttr)
	}
}
