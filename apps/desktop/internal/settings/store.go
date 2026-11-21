package settings

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
)

const (
	appDirName  = "odela"
	fileName    = "settings.json"
	fileMode    = 0o600
	dirMode     = 0o700
	tempPattern = ".settings-*.json"
)

// Store persists Settings at a single path. The zero value is not usable; use
// NewStore or DefaultPath.
type Store struct {
	path string
	mu   sync.Mutex
}

// NewStore returns a store writing to path.
func NewStore(path string) *Store { return &Store{path: path} }

// DefaultPath returns <user config>/odela/settings.json.
func DefaultPath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", fmt.Errorf("settings: user config dir: %w", err)
	}
	return filepath.Join(dir, appDirName, fileName), nil
}

// Path reports the file the store reads and writes.
func (s *Store) Path() string { return s.path }

// Load reads the settings. A missing file yields the defaults rather than an
// error, which is the first-run case. A malformed file is an error and leaves
// the previous settings on disk untouched.
func (s *Store) Load() (Settings, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.load()
}

func (s *Store) load() (Settings, error) {
	v := Default()
	data, err := os.ReadFile(s.path)
	if errors.Is(err, os.ErrNotExist) {
		return v, nil
	}
	if err != nil {
		return v, fmt.Errorf("settings: read %s: %w", s.path, err)
	}
	if err := json.Unmarshal(data, &v); err != nil {
		return Default(), fmt.Errorf("settings: parse %s: %w", s.path, err)
	}
	v.Normalize()
	return v, nil
}

// Save normalizes v, then atomically replaces the settings file: it writes a
// fresh 0600 file in the same directory, syncs it, and renames it into place.
// A reader therefore never sees a partial document, and a crash leaves either
// the old file or the new one.
func (s *Store) Save(v Settings) error {
	v.Normalize()
	data, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return fmt.Errorf("settings: encode: %w", err)
	}
	data = append(data, '\n')

	s.mu.Lock()
	defer s.mu.Unlock()
	if err := os.MkdirAll(filepath.Dir(s.path), dirMode); err != nil {
		return fmt.Errorf("settings: create config dir: %w", err)
	}
	if err := writeAtomic(s.path, data); err != nil {
		return fmt.Errorf("settings: write %s: %w", s.path, err)
	}
	return nil
}

// writeAtomic replaces path with data through a temporary file in the same
// directory. The temporary file is created 0600, so the final file keeps that
// mode even when an older file was more permissive.
func writeAtomic(path string, data []byte) (err error) {
	dir := filepath.Dir(path)
	f, err := os.CreateTemp(dir, tempPattern)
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
