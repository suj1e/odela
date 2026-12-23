//go:build windows

package rpc

import (
	"os/exec"
	"syscall"
)

// hideWindow 让 Windows 上拉起的外部进程不创建可见控制台窗口。
func hideWindow(cmd *exec.Cmd) {
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	cmd.SysProcAttr.HideWindow = true
}
