package control

import (
	"os"
	"path/filepath"
	"runtime"
)

// Paths are the two files that make up the control endpoint. They belong to
// one user; nothing is shared between users.
type Paths struct {
	Socket string
	Token  string
}

// Dir is the directory holding both files.
func (p Paths) Dir() string { return filepath.Dir(p.Socket) }

// DefaultPaths resolves <user data dir>/run/control.sock and
// <user data dir>/run/control.token for the current platform. It deliberately
// does not reuse core's run paths (ADR-0006): the control plane and core IPC
// are separate channels.
func DefaultPaths() (Paths, error) {
	base, err := userDataDir()
	if err != nil {
		return Paths{}, err
	}
	dir := filepath.Join(base, "run")
	return Paths{
		Socket: filepath.Join(dir, "control.sock"),
		Token:  filepath.Join(dir, "control.token"),
	}, nil
}

func userDataDir() (string, error) {
	switch runtime.GOOS {
	case "linux":
		if base := os.Getenv("XDG_RUNTIME_DIR"); base != "" {
			return filepath.Join(base, "odela"), nil
		}
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		return filepath.Join(home, ".local", "state", "odela"), nil
	case "windows":
		if base := os.Getenv("LOCALAPPDATA"); base != "" {
			return filepath.Join(base, "odela"), nil
		}
		base, err := os.UserConfigDir()
		if err != nil {
			return "", err
		}
		return filepath.Join(base, "odela"), nil
	default:
		base, err := os.UserConfigDir()
		if err != nil {
			return "", err
		}
		return filepath.Join(base, "odela"), nil
	}
}

// ensureDir creates the run directory with 0700 when needed.
func ensureDir(dir string) error {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	return nil
}
