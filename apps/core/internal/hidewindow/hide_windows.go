//go:build windows

// Package hidewindow hides child process console windows on Windows.
package hidewindow

import (
	"os/exec"
	"syscall"
)

// Apply hides the console window a child process would otherwise create.
func Apply(cmd *exec.Cmd) {
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	cmd.SysProcAttr.HideWindow = true
}
