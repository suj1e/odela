//go:build !windows

package desktop

import (
	"os/exec"
	"syscall"
)

// detach puts cored in its own session so closing the desktop does not send it
// a terminal signal or wait for it.
func detach(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
}
