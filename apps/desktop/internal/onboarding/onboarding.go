// Package onboarding holds the first-run welcome flow and the small file that
// records whether the user has seen it. The flow is plain native UI: three
// short steps about local-first operation, core-held sessions and the OMP/Pi
// adapters, with no mock screenshots.
package onboarding

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const (
	// Version is the onboarding document version. Bump it if the flow changes
	// in a way that should be shown again.
	Version = 1

	appDirName  = "odela"
	fileName    = "onboarding.json"
	fileMode    = 0o600
	dirMode     = 0o700
	tempPattern = ".onboarding-*.json"
)

// State is the persisted first-run record. CompletedAt is set when the flow
// finishes, whether by finishing every step or skipping.
type State struct {
	Version     int       `json:"version"`
	Completed   bool      `json:"completed"`
	CompletedAt time.Time `json:"completed_at,omitempty"`
}

// Default returns the first-run state.
func Default() State { return State{Version: Version} }

// Store persists State at a single path.
type Store struct {
	path string
	mu   sync.Mutex
}

// NewStore returns a store writing to path.
func NewStore(path string) *Store { return &Store{path: path} }

// DefaultPath returns <user config>/odela/onboarding.json.
func DefaultPath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("onboarding: user config dir: %w", err)
	}
	return filepath.Join(dir, appDirName, fileName), nil
}

// Path reports the file the store reads and writes.
func (s *Store) Path() string { return s.path }

// Load reads the state. A missing file means a fresh install, so it yields the
// default (not completed) state without an error.
func (s *Store) Load() (State, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.load()
}

func (s *Store) load() (State, error) {
	st := Default()
	data, err := os.ReadFile(s.path)
	if errors.Is(err, os.ErrNotExist) {
		return st, nil
	}
	if err != nil {
		return st, fmt.Errorf("onboarding: read %s: %w", s.path, err)
	}
	if err := json.Unmarshal(data, &st); err != nil {
		return Default(), fmt.Errorf("onboarding: parse %s: %w", s.path, err)
	}
	if st.Version == 0 {
		st.Version = Version
	}
	return st, nil
}

// ShouldShow reports whether the welcome flow still has to run.
func (s *Store) ShouldShow() (bool, error) {
	st, err := s.Load()
	if err != nil {
		return false, err
	}
	return !st.Completed, nil
}

// Save atomically replaces the state file with a fresh 0600 file.
func (s *Store) Save(st State) error {
	if st.Version == 0 {
		st.Version = Version
	}
	data, err := json.MarshalIndent(st, "", "  ")
	if err != nil {
		return fmt.Errorf("onboarding: encode: %w", err)
	}
	data = append(data, '\n')

	s.mu.Lock()
	defer s.mu.Unlock()
	if err := os.MkdirAll(filepath.Dir(s.path), dirMode); err != nil {
		return fmt.Errorf("onboarding: create config dir: %w", err)
	}
	if err := writeAtomic(s.path, data); err != nil {
		return fmt.Errorf("onboarding: write %s: %w", s.path, err)
	}
	return nil
}

func writeAtomic(path string, data []byte) (err error) {
	f, err := os.CreateTemp(filepath.Dir(path), tempPattern)
	if err != nil {
		return err
	}
	tmp := f.Name()
	defer func() {
		if err != nil {
			os.Remove(tmp)
		}
	}()
	if err = f.Chmod(fileMode); err != nil {
		f.Close()
		return err
	}
	if _, err = f.Write(data); err != nil {
		f.Close()
		return err
	}
	if err = f.Sync(); err != nil {
		f.Close()
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
