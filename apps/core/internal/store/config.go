package store

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"github.com/suj1e/odela/apps/core/internal/model"
)

// EnsureConfig loads config.json, creating the default file when missing.
func (s *Store) EnsureConfig() (model.Config, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	path := s.ConfigPath()
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		cfg := model.DefaultConfig()
		encoded, mErr := json.MarshalIndent(cfg, "", "  ")
		if mErr != nil {
			return model.Config{}, mErr
		}
		encoded = append(encoded, '\n')
		if wErr := writeFileAtomic(path, encoded); wErr != nil {
			return model.Config{}, fmt.Errorf("write default config: %w", wErr)
		}
		return cfg, nil
	}
	if err != nil {
		return model.Config{}, fmt.Errorf("read config: %w", err)
	}
	var cfg model.Config
	if err := json.Unmarshal(data, &cfg); err != nil {
		return model.Config{}, fmt.Errorf("parse config %s: %w", path, err)
	}
	if cfg.DefaultAgent == "" {
		cfg.DefaultAgent = model.DefaultConfig().DefaultAgent
	}
	return cfg, nil
}

// SaveConfig atomically rewrites config.json.
func (s *Store) SaveConfig(cfg model.Config) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if cfg.DefaultAgent == "" {
		cfg.DefaultAgent = model.DefaultConfig().DefaultAgent
	}
	encoded, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}
	encoded = append(encoded, '\n')
	if err := os.MkdirAll(s.dataDir, 0o755); err != nil {
		return err
	}
	return writeFileAtomic(s.ConfigPath(), encoded)
}

func writeFileAtomic(path string, data []byte) error {
	dir := filepath.Dir(path)
	tmp, err := os.CreateTemp(dir, ".odela-tmp-*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	cleanup := func() {
		_ = tmp.Close()
		_ = os.Remove(tmpName)
	}
	if _, err := tmp.Write(data); err != nil {
		cleanup()
		return err
	}
	if err := tmp.Sync(); err != nil {
		cleanup()
		return err
	}
	if err := tmp.Close(); err != nil {
		_ = os.Remove(tmpName)
		return err
	}
	if err := os.Chmod(tmpName, 0o644); err != nil {
		_ = os.Remove(tmpName)
		return err
	}
	if err := os.Rename(tmpName, path); err != nil {
		_ = os.Remove(tmpName)
		return err
	}
	return nil
}
