package session

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// store persists session records so a core restart can list and resume
// sessions. Native harness session files live next to them and remain the
// source of truth for transcripts.
type store struct {
	sessionsDir string
	nativeDir   string
}

func newStore(stateDir string) (*store, error) {
	if stateDir == "" {
		return nil, nil
	}
	s := &store{
		sessionsDir: filepath.Join(stateDir, "sessions"),
		nativeDir:   filepath.Join(stateDir, "native"),
	}
	for _, dir := range []string{stateDir, s.sessionsDir, s.nativeDir} {
		if err := os.MkdirAll(dir, 0o700); err != nil {
			return nil, err
		}
	}
	return s, nil
}

// nativePath reserves a deterministic native session path for a resumable
// harness. Real adapters may report their own path instead.
func (s *store) nativePath(sessionID string) string {
	if s == nil {
		return ""
	}
	return filepath.Join(s.nativeDir, sessionID+".jsonl")
}

func (s *store) save(record protocol.Session) error {
	if s == nil {
		return nil
	}
	// The native file is derived from the session id; never persist it as
	// identity. The index keeps only resumable metadata.
	record.NativeSessionFile = nil
	payload, err := json.Marshal(record)
	if err != nil {
		return err
	}
	path := filepath.Join(s.sessionsDir, record.Id+".json")
	tmp, err := os.CreateTemp(s.sessionsDir, ".session-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)
	if err := tmp.Chmod(0o600); err != nil {
		tmp.Close()
		return err
	}
	if _, err := tmp.Write(append(payload, '\n')); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmpName, path)
}

func (s *store) load() ([]protocol.Session, error) {
	if s == nil {
		return nil, nil
	}
	entries, err := os.ReadDir(s.sessionsDir)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	records := make([]protocol.Session, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".json") || strings.HasPrefix(entry.Name(), ".") {
			continue
		}
		payload, err := os.ReadFile(filepath.Join(s.sessionsDir, entry.Name()))
		if err != nil {
			return nil, err
		}
		var record protocol.Session
		if err := json.Unmarshal(payload, &record); err != nil {
			return nil, err
		}
		records = append(records, record)
	}
	sort.Slice(records, func(i, j int) bool {
		if records[i].CreatedAt.Equal(records[j].CreatedAt) {
			return records[i].Id < records[j].Id
		}
		return records[i].CreatedAt.Before(records[j].CreatedAt)
	})
	return records, nil
}

// delete removes the session record and its native session file.
func (s *store) delete(sessionID, nativeFile string) error {
	if s == nil {
		return nil
	}
	var errs []error
	if err := os.Remove(filepath.Join(s.sessionsDir, sessionID+".json")); err != nil && !errors.Is(err, os.ErrNotExist) {
		errs = append(errs, err)
	}
	if nativeFile != "" {
		if err := os.Remove(nativeFile); err != nil && !errors.Is(err, os.ErrNotExist) {
			errs = append(errs, err)
		}
	}
	legacy := filepath.Join(s.nativeDir, sessionID+".jsonl")
	if err := os.Remove(legacy); err != nil && !errors.Is(err, os.ErrNotExist) {
		errs = append(errs, err)
	}
	return errors.Join(errs...)
}
