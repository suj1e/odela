package desktop

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"
)

const sessionStateVersion = 1

// SessionStore persists the last core session id so a relaunch reattaches
// instead of opening another OMP session. The file is 0600 under the user
// config dir, like the other desktop state.
type SessionStore struct {
	path string
	mu   sync.Mutex
}

type persistedSession struct {
	Version   int    `json:"version"`
	SessionID string `json:"sessionId"`
}

// NewSessionStore returns a store writing path. Tests use a temp path.
func NewSessionStore(path string) *SessionStore { return &SessionStore{path: path} }

// DefaultSessionStore returns the store under <user config>/odela/session.json,
// or nil when the platform has no config dir.
func DefaultSessionStore() *SessionStore {
	dir, err := os.UserConfigDir()
	if err != nil {
		return nil
	}
	return NewSessionStore(filepath.Join(dir, "odela", "session.json"))
}

// Path reports the file the store reads and writes.
func (s *SessionStore) Path() string {
	if s == nil {
		return ""
	}
	return s.path
}

// Load returns the saved session id. A missing file is not an error.
func (s *SessionStore) Load() (string, error) {
	if s == nil {
		return "", nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	data, err := os.ReadFile(s.path)
	if err != nil {
		if os.IsNotExist(err) {
			return "", nil
		}
		return "", fmt.Errorf("desktop: read session state: %w", err)
	}
	var st persistedSession
	if err := json.Unmarshal(data, &st); err != nil {
		return "", fmt.Errorf("desktop: decode session state: %w", err)
	}
	if st.Version != sessionStateVersion {
		return "", nil
	}
	return st.SessionID, nil
}

// Save writes the id atomically with 0600 permissions.
func (s *SessionStore) Save(sessionID string) error {
	if s == nil || sessionID == "" {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	dir := filepath.Dir(s.path)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return fmt.Errorf("desktop: create session state dir: %w", err)
	}
	data, err := json.Marshal(persistedSession{Version: sessionStateVersion, SessionID: sessionID})
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(dir, ".session-*.json")
	if err != nil {
		return fmt.Errorf("desktop: create session state: %w", err)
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
		return fmt.Errorf("desktop: replace session state: %w", err)
	}
	return nil
}
