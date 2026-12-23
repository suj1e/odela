//go:build !windows

package rpc

import "os/exec"

// hideWindow 在非 Windows 平台无需处理可见控制台窗口。
func hideWindow(*exec.Cmd) {}
