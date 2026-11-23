//go:build windows

package desktop

import (
	"os/exec"
	"syscall"
)

// hideConsole starts a console-subsystem helper without a console window.
// The session title generator is a separate omp process; without this it
// flashes a terminal on the first message of every new session.
func hideConsole(cmd *exec.Cmd) {
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	cmd.SysProcAttr.HideWindow = true
	cmd.SysProcAttr.CreationFlags |= 0x08000000 // CREATE_NO_WINDOW
}
