package hidewindow

import (
	"os/exec"
	"runtime"
	"testing"
)

func TestApplyHidesConsoleWindowOnWindows(t *testing.T) {
	cmd := &exec.Cmd{}
	Apply(cmd)
	if runtime.GOOS == "windows" {
		if cmd.SysProcAttr == nil || !cmd.SysProcAttr.HideWindow {
			t.Fatalf("HideWindow not set on Windows: %+v", cmd.SysProcAttr)
		}
	} else if cmd.SysProcAttr != nil {
		t.Fatalf("unexpected SysProcAttr on %s: %+v", runtime.GOOS, cmd.SysProcAttr)
	}
}
