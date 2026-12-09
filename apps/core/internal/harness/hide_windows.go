//go:build windows

package harness

import (
	"os/exec"
	"syscall"
)

// HideConsole starts a console-subsystem harness with no console window.
// Pi RPC is a headless transport; it never needs a console window.
func HideConsole(cmd *exec.Cmd) {
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	cmd.SysProcAttr.HideWindow = true
	cmd.SysProcAttr.CreationFlags |= 0x08000000 // CREATE_NO_WINDOW
}
