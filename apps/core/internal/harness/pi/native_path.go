package pi

import (
	"os"
	"path/filepath"
	"strings"
)

// NativeSessionPath returns the path Pi uses for a session when it is not
// given --session-dir: ~/.pi/agent/sessions/<encoded-cwd>/<file>. Keeping
// odela's files here is what makes a plain `pi -c` in the session cwd find
// them; --session-dir is an isolated store and would hide them from the TUI.
func (a *Adapter) NativeSessionPath(cwd, sessionID string) string {
	if strings.TrimSpace(cwd) == "" || strings.TrimSpace(sessionID) == "" {
		return ""
	}
	agentDir := strings.TrimSpace(os.Getenv("PI_CODING_AGENT_DIR"))
	if agentDir == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return ""
		}
		agentDir = filepath.Join(home, ".pi", "agent")
	}
	absolute, err := filepath.Abs(cwd)
	if err != nil {
		absolute = cwd
	}
	safe := strings.TrimLeft(absolute, `/\`)
	safe = strings.NewReplacer(`\`, "-", "/", "-", ":", "-").Replace(safe)
	return filepath.Join(agentDir, "sessions", "--"+safe+"--", sessionID+".jsonl")
}
