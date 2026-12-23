package store

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"sort"

	"github.com/suj1e/odela/apps/core/internal/model"
)

// ListMeta reads every valid meta.json, skipping corrupt records with a log.
func (s *Store) ListMeta() ([]model.BotMeta, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	entries, err := os.ReadDir(s.botsDir)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return []model.BotMeta{}, nil
		}
		return nil, err
	}
	out := make([]model.BotMeta, 0, len(entries))
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		id := entry.Name()
		if !model.ValidBotID(id) {
			continue
		}
		meta, err := readMetaFile(s.botsDir, id)
		if err != nil {
			s.logger.Warn("skipping bot meta", "bot", id, "err", err)
			continue
		}
		if meta.ID != id {
			s.logger.Warn("skipping bot meta with mismatched id", "dir", id, "meta_id", meta.ID)
			continue
		}
		out = append(out, meta)
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if a.ID == model.DefaultBotID || b.ID == model.DefaultBotID {
			return a.ID == model.DefaultBotID && b.ID != model.DefaultBotID
		}
		if a.CreatedAt != b.CreatedAt {
			return a.CreatedAt < b.CreatedAt
		}
		if a.Name != b.Name {
			return a.Name < b.Name
		}
		return a.ID < b.ID
	})
	return out, nil
}

// GetMeta loads one bot's meta.json.
func (s *Store) GetMeta(id string) (model.BotMeta, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !model.ValidBotID(id) {
		return model.BotMeta{}, ErrInvalidBotID
	}
	return readMetaFile(s.botsDir, id)
}

func readMetaFile(botsDir, id string) (model.BotMeta, error) {
	path := botsDir + string(os.PathSeparator) + id + string(os.PathSeparator) + "meta.json"
	data, err := os.ReadFile(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return model.BotMeta{}, ErrNotFound
		}
		return model.BotMeta{}, err
	}
	var meta model.BotMeta
	if err := json.Unmarshal(data, &meta); err != nil {
		return model.BotMeta{}, fmt.Errorf("parse meta: %w", err)
	}
	return meta, nil
}

// SaveMeta atomically writes bots/<id>/meta.json, creating the directory.
func (s *Store) SaveMeta(meta model.BotMeta) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	dir, err := s.BotDir(meta.ID)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	encoded, err := json.MarshalIndent(meta, "", "  ")
	if err != nil {
		return err
	}
	encoded = append(encoded, '\n')
	return writeFileAtomic(dir+string(os.PathSeparator)+"meta.json", encoded)
}

// DeleteBotDir removes the bot's record directory.
func (s *Store) DeleteBotDir(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	dir, err := s.BotDir(id)
	if err != nil {
		return err
	}
	if err := os.RemoveAll(dir); err != nil {
		return err
	}
	return nil
}
