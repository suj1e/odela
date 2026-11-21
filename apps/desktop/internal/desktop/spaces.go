package desktop

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"sync"

	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

const spacesVersion = 1

// SpaceStore persists the sidebar's workspaces and the active one.
type SpaceStore struct {
	path string
	mu   sync.Mutex
}

type spacesFile struct {
	Version int           `json:"version"`
	Active  string        `json:"active"`
	Spaces  []shell.Space `json:"spaces"`
}

func NewSpaceStore(path string) *SpaceStore { return &SpaceStore{path: path} }

// DefaultSpaceStore returns <user config>/odela/spaces.json, or nil.
func DefaultSpaceStore() *SpaceStore {
	dir, err := os.UserConfigDir()
	if err != nil {
		return nil
	}
	return NewSpaceStore(filepath.Join(dir, "odela", "spaces.json"))
}

func (s *SpaceStore) Path() string {
	if s == nil {
		return ""
	}
	return s.path
}

// Load returns the persisted spaces and active id. A missing file is empty.
func (s *SpaceStore) Load() ([]shell.Space, string, error) {
	if s == nil {
		return nil, "", nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	data, err := os.ReadFile(s.path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, "", nil
		}
		return nil, "", fmt.Errorf("desktop: read spaces: %w", err)
	}
	var file spacesFile
	if err := json.Unmarshal(data, &file); err != nil {
		return nil, "", fmt.Errorf("desktop: decode spaces: %w", err)
	}
	if file.Version != spacesVersion {
		return nil, "", nil
	}
	return file.Spaces, file.Active, nil
}

// Save writes spaces atomically with 0600 permissions.
func (s *SpaceStore) Save(spaces []shell.Space, active string) error {
	if s == nil {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	dir := filepath.Dir(s.path)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return fmt.Errorf("desktop: create spaces dir: %w", err)
	}
	data, err := json.Marshal(spacesFile{Version: spacesVersion, Active: active, Spaces: spaces})
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".spaces-*.json")
	if err != nil {
		return fmt.Errorf("desktop: create spaces: %w", err)
	}
	name := tmp.Name()
	defer os.Remove(name)
	if err := tmp.Chmod(0o600); err != nil {
		tmp.Close()
		return err
	}
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Rename(name, s.path); err != nil {
		return fmt.Errorf("desktop: replace spaces: %w", err)
	}
	return nil
}

func (a *App) saveSpaces() {
	if a.opts.SpacesStore == nil {
		return
	}
	if err := a.opts.SpacesStore.Save(a.spaces, a.activeSpace); err != nil {
		log.Printf("desktop: save spaces: %v", err)
	}
}
