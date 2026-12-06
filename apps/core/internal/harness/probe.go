package harness

import (
	"context"
	"os/exec"
	"strings"
	"time"
)

// CheckBinary reports whether a harness executable is installed and, when
// available, the first line of its --version output.
func CheckBinary(ctx context.Context, binary string) (bool, string) {
	path, err := exec.LookPath(binary)
	if err != nil {
		return false, ""
	}
	checkCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	output, err := exec.CommandContext(checkCtx, path, "--version").CombinedOutput()
	if err != nil {
		return true, ""
	}
	line := strings.TrimSpace(strings.SplitN(string(output), "\n", 2)[0])
	if len(line) > 160 {
		line = line[:160]
	}
	return true, line
}
