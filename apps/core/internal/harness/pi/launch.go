// Package pi adapts the Pi `--mode rpc` JSONL protocol to workspace commands
// and events. Raw Pi frames never leave this package.
package pi

import (
	"bufio"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/harness"
)

// reservedLaunchArgs are flags the adapter owns. Config.Args may not contain
// them; otherwise a user could replace the session, model, or protocol mode.
var reservedLaunchArgs = map[string]struct{}{
	"--mode":        {},
	"--session":     {},
	"--session-dir": {},
	"--session-id":  {},
	"--model":       {},
	"--models":      {},
	"--provider":    {},
	"--fork":        {},
	"--print":       {},
	"-p":            {},
	"--no-session":  {},
	"--continue":    {},
	"-c":            {},
	"--resume":      {},
	"-r":            {},
}

func validateLaunchArgs(args []string) error {
	for _, arg := range args {
		name := arg
		if index := strings.IndexByte(arg, '='); index > 0 {
			name = arg[:index]
		}
		if _, reserved := reservedLaunchArgs[name]; reserved {
			return fmt.Errorf("pi: launch argument %q is controlled by the adapter and cannot be overridden", name)
		}
	}
	return nil
}

// sessionHeaderCwd reads the cwd recorded in Pi's first session JSONL line.
func sessionHeaderID(path string) string {
	_, id, _ := readSessionHeader(path)
	return id
}

func sessionHeaderCwd(path string) string {
	cwd, _, _ := readSessionHeader(path)
	return cwd
}

// readSessionHeader scans the small header prefix Pi writes. Real Pi sessions
// start with metadata lines (for example a title) before the session record, so
// only the first line is not enough.
func readSessionHeader(path string) (cwd, id string, ok bool) {
	file, err := os.Open(path)
	if err != nil {
		return "", "", false
	}
	defer file.Close()
	scanner := bufio.NewScanner(file)
	scanner.Buffer(make([]byte, 64*1024), 256*1024)
	for line := 0; line < 32 && scanner.Scan(); line++ {
		text := strings.TrimSpace(strings.TrimPrefix(scanner.Text(), "\ufeff"))
		if text == "" {
			continue
		}
		var header struct {
			Type    string `json:"type"`
			ID      string `json:"id"`
			Cwd     string `json:"cwd"`
			Session struct {
				ID  string `json:"id"`
				Cwd string `json:"cwd"`
			} `json:"session"`
		}
		if json.Unmarshal([]byte(text), &header) != nil {
			continue
		}
		if header.Type != "" && header.Type != "session" {
			continue
		}
		candidateID := strings.TrimSpace(header.ID)
		if candidateID == "" {
			candidateID = strings.TrimSpace(header.Session.ID)
		}
		candidateCwd := strings.TrimSpace(header.Cwd)
		if candidateCwd == "" {
			candidateCwd = strings.TrimSpace(header.Session.Cwd)
		}
		if candidateID == "" && candidateCwd == "" {
			continue
		}
		return candidateCwd, candidateID, true
	}
	return "", "", false
}

// sameCwd compares two working directories after making them absolute and
// resolving symlinks. Windows paths compare case-insensitively.
func sameCwd(left, right string) bool {
	if strings.TrimSpace(left) == "" || strings.TrimSpace(right) == "" {
		return false
	}
	normalize := func(value string) string {
		if absolute, err := filepath.Abs(value); err == nil {
			value = absolute
		}
		if resolved, err := filepath.EvalSymlinks(value); err == nil {
			value = resolved
		}
		return filepath.Clean(value)
	}
	left, right = normalize(left), normalize(right)
	if runtime.GOOS == "windows" {
		return strings.EqualFold(left, right)
	}
	return left == right
}

// spawnCwd is the directory Pi will run in. An empty SpawnInput.Cwd inherits
// the core process's working directory.
func spawnCwd(input harness.SpawnInput) string {
	if input.Cwd != "" {
		return input.Cwd
	}
	cwd, err := os.Getwd()
	if err != nil {
		return ""
	}
	return cwd
}

// sessionArgs resumes Pi through --session. Prefer the Pi session id embedded
// in the JSONL header so a renamed file still resolves through --session-dir;
// fall back to the path. A cwd mismatch is an explicit error: forking here
// silently creates a new session that the user did not ask for.
func (a *Adapter) sessionArgs(input harness.SpawnInput) ([]string, error) {
	if input.SessionFile == "" {
		return nil, nil
	}
	if recorded := sessionHeaderCwd(input.SessionFile); recorded != "" && !sameCwd(recorded, spawnCwd(input)) {
		return nil, fmt.Errorf("pi: session cwd %q does not match launch cwd %q; refusing to fork", recorded, spawnCwd(input))
	}
	if id := sessionHeaderID(input.SessionFile); id != "" {
		return []string{"--session", id}, nil
	}
	return []string{"--session", input.SessionFile}, nil
}

// launchSpec is the fully resolved process launch. Keeping it separate from
// Spawn lets tests inspect args and environment without starting Pi.
type launchSpec struct {
	args []string
	env  []string
}

// launch resolves the session strategy and builds the command environment.
// Pi owns approval and compaction policy; odela only starts RPC mode.
func (a *Adapter) launch(input harness.SpawnInput) (launchSpec, error) {
	if err := validateLaunchArgs(a.config.Args); err != nil {
		return launchSpec{}, err
	}
	args := []string{"--mode", "rpc"}
	if a.config.SessionDir != "" {
		args = append(args, "--session-dir", a.config.SessionDir)
	}
	if input.Model != "" {
		args = append(args, "--model", input.Model)
	}
	sessionArgs, err := a.sessionArgs(input)
	if err != nil {
		return launchSpec{}, err
	}
	args = append(args, sessionArgs...)
	args = append(args, a.config.Args...)
	return launchSpec{args: args, env: a.environment()}, nil
}

// environment overlays Config.Environment on the host environment.
func (a *Adapter) environment() []string {
	values := make(map[string]string)
	for _, entry := range os.Environ() {
		key, value, ok := strings.Cut(entry, "=")
		if ok {
			values[key] = value
		}
	}
	keys := make([]string, 0, len(a.config.Environment))
	for key := range a.config.Environment {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	for _, key := range keys {
		setEnvironment(values, key, a.config.Environment[key])
	}
	keys = keys[:0]
	for key := range values {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	environment := make([]string, 0, len(keys))
	for _, key := range keys {
		environment = append(environment, key+"="+values[key])
	}
	return environment
}

// setEnvironment assigns key case-insensitively on Windows so PATH and Path
// cannot both reach the child.
func setEnvironment(values map[string]string, key, value string) {
	if runtime.GOOS == "windows" {
		for existing := range values {
			if existing != key && strings.EqualFold(existing, key) {
				delete(values, existing)
			}
		}
	}
	values[key] = value
}
