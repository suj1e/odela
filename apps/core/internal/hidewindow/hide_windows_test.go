//go:build windows

package hidewindow

import (
	"os/exec"
	"testing"
)

func TestApplyHidesConsoleWindowOnWindows(t *testing.T) {
	cmd := &exec.Cmd{}
	Apply(cmd)
	if cmd.SysProcAttr == nil || !cmd.SysProcAttr.HideWindow {
		t.Fatalf("HideWindow not set on Windows: %+v", cmd.SysProcAttr)
	}
}
