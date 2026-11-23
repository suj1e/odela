//go:build windows

package harness

import (
	"os/exec"
	"syscall"
)

// HideConsole starts a console-subsystem harness without a console window.
// OMP and Pi communicate over stdin/stdout pipes; they never need a terminal.
func HideConsole(cmd *exec.Cmd) {
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	cmd.SysProcAttr.HideWindow = true
	// CREATE_NO_WINDOW prevents the console from being allocated at all.
	cmd.SysProcAttr.CreationFlags |= 0x08000000
}
