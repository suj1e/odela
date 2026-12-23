//go:build windows

package rpc

import (
	"os/exec"
	"testing"
)

func TestHideWindowSetsHideWindowFlag(t *testing.T) {
	cmd := exec.Command("odelad", "serve")
	hideWindow(cmd)
	if cmd.SysProcAttr == nil || !cmd.SysProcAttr.HideWindow {
		t.Fatalf("Windows 拉起子进程必须设置 SysProcAttr.HideWindow=true: %+v", cmd.SysProcAttr)
	}
}
