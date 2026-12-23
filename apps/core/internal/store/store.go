// Package store owns odela's on-disk JSON/JSONL persistence.
package store

import (
	"errors"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"sync"

	"github.com/suj1e/odela/apps/core/internal/model"
)

// Sentinel errors mapped to contract errors by the service layer.
var (
	ErrNotFound            = errors.New("not found")
	ErrMessageNotFound     = errors.New("message not found")
	ErrNotQuestion         = errors.New("not a question")
	ErrAlreadyAnswered     = errors.New("question already answered")
	ErrInvalidBotID        = errors.New("invalid bot id")
	ErrInvalidAttachmentID = errors.New("invalid attachment id")
	ErrAttachmentNotFound  = errors.New("attachment not found")
	ErrAttachmentInUse     = errors.New("attachment in use")
	ErrAttachmentOffset    = errors.New("attachment offset out of range")
)

// Store is the daemon's single writer for ~/.odela contents.
type Store struct {
	dataDir string
	botsDir string
	logger  *slog.Logger
	mu      sync.Mutex
}

// New prepares the data directory and returns a Store.
func New(dataDir string, logger *slog.Logger) (*Store, error) {
	abs, err := filepath.Abs(dataDir)
	if err != nil {
		return nil, err
	}
	if logger == nil {
		logger = slog.New(slog.NewTextHandler(io.Discard, nil))
	}
	s := &Store{
		dataDir: abs,
		botsDir: filepath.Join(abs, "bots"),
		logger:  logger,
	}
	if err := os.MkdirAll(s.botsDir, 0o755); err != nil {
		return nil, err
	}
	return s, nil
}

// DataDir returns the absolute data directory path.
func (s *Store) DataDir() string { return s.dataDir }

// ConfigPath returns the config.json path.
func (s *Store) ConfigPath() string { return filepath.Join(s.dataDir, "config.json") }

// BotDir returns the absolute directory for a validated bot id.
func (s *Store) BotDir(id string) (string, error) {
	if !model.ValidBotID(id) {
		return "", ErrInvalidBotID
	}
	return filepath.Join(s.botsDir, id), nil
}

func (s *Store) metaPath(id string) (string, error) {
	dir, err := s.BotDir(id)
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "meta.json"), nil
}

func (s *Store) messagesPath(id string) (string, error) {
	dir, err := s.BotDir(id)
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "messages.jsonl"), nil
}
