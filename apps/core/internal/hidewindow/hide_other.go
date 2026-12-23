//go:build !windows

// Package hidewindow hides child process console windows on Windows.
package hidewindow

import "os/exec"

// Apply is a no-op outside Windows.
func Apply(*exec.Cmd) {}
