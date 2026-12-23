package store

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"time"

	"github.com/suj1e/odela/apps/core/internal/model"
)

func (s *Store) readStatePath(id string) (string, error) {
	dir, err := s.BotDir(id)
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "read.json"), nil
}

func validReadState(st model.ReadState) bool {
	if st.UpdatedAt == "" {
		return false
	}
	if _, err := time.Parse(time.RFC3339Nano, st.UpdatedAt); err != nil {
		return false
	}
	if st.LastReadMessageID != nil && !model.ValidMessageID(*st.LastReadMessageID) {
		return false
	}
	return true
}

// EnsureReadState loads read.json, or initializes legacy/missing/corrupt state
// to the current last message id (all existing history read) and writes it.
func (s *Store) EnsureReadState(botID string) (model.ReadState, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.ensureReadStateUnlocked(botID)
}

func (s *Store) ensureReadStateUnlocked(botID string) (model.ReadState, error) {
	path, err := s.readStatePath(botID)
	if err != nil {
		return model.ReadState{}, err
	}
	data, readErr := os.ReadFile(path)
	if readErr == nil {
		var st model.ReadState
		if json.Unmarshal(data, &st) == nil && validReadState(st) {
			return st, nil
		}
		s.logger.Warn("corrupt read.json; treating as missing", "bot", botID)
	} else if !errors.Is(readErr, os.ErrNotExist) {
		return model.ReadState{}, readErr
	}
	msgs, err := s.readMessagesUnlocked(botID)
	if err != nil {
		return model.ReadState{}, err
	}
	var last *string
	var lastID string
	if len(msgs) > 0 {
		lastID = msgs[len(msgs)-1].ID
		last = &lastID
	}
	st := model.ReadState{LastReadMessageID: last, UpdatedAt: model.NowTimestamp()}
	if err := s.writeReadStateUnlocked(botID, st); err != nil {
		return model.ReadState{}, err
	}
	return st, nil
}

// SaveReadState atomically writes read.json.
func (s *Store) SaveReadState(botID string, st model.ReadState) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.writeReadStateUnlocked(botID, st)
}

func (s *Store) writeReadStateUnlocked(botID string, st model.ReadState) error {
	path, err := s.readStatePath(botID)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	if st.UpdatedAt == "" {
		st.UpdatedAt = model.NowTimestamp()
	}
	encoded, err := json.MarshalIndent(st, "", "  ")
	if err != nil {
		return err
	}
	encoded = append(encoded, '\n')
	return writeFileAtomic(path, encoded)
}
