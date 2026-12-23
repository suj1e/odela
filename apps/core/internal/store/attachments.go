package store

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/suj1e/odela/apps/core/internal/model"
)

// AttachmentsDir returns the attachments directory for a validated Bot id.
func (s *Store) AttachmentsDir(botID string) (string, error) {
	dir, err := s.BotDir(botID)
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "attachments"), nil
}

// AttachmentDir returns bots/<id>/attachments/<attachmentId> after validation.
func (s *Store) AttachmentDir(botID, attachmentID string) (string, error) {
	if !model.ValidBotID(botID) {
		return "", ErrInvalidBotID
	}
	if !model.ValidAttachmentID(attachmentID) {
		return "", ErrInvalidAttachmentID
	}
	dir, err := s.BotDir(botID)
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "attachments", attachmentID), nil
}

// SaveAttachment atomically creates an attachment directory from a staging
// directory (blob + meta.json) and never overwrites an existing id.
func (s *Store) SaveAttachment(botID string, att model.Attachment, blob []byte) error {
	if !model.ValidAttachment(att) {
		return fmt.Errorf("invalid attachment metadata")
	}
	if int64(len(blob)) != att.Size {
		return fmt.Errorf("attachment size mismatch")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	base, err := s.AttachmentsDir(botID)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(base, 0o755); err != nil {
		return err
	}
	target := filepath.Join(base, att.ID)
	if _, err := os.Stat(target); err == nil {
		return fmt.Errorf("attachment %s already exists", att.ID)
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	staging, err := os.MkdirTemp(base, ".staging-")
	if err != nil {
		return err
	}
	keep := false
	defer func() {
		if !keep {
			_ = os.RemoveAll(staging)
		}
	}()
	if err := os.WriteFile(filepath.Join(staging, "blob"), blob, 0o644); err != nil {
		return err
	}
	meta, err := json.MarshalIndent(att, "", "  ")
	if err != nil {
		return err
	}
	meta = append(meta, '\n')
	if err := os.WriteFile(filepath.Join(staging, "meta.json"), meta, 0o644); err != nil {
		return err
	}
	if err := os.Rename(staging, target); err != nil {
		return err
	}
	keep = true
	return nil
}

func (s *Store) readAttachmentMetaUnlocked(botID, attachmentID string) (model.Attachment, string, error) {
	dir, err := s.AttachmentDir(botID, attachmentID)
	if err != nil {
		if errors.Is(err, ErrInvalidAttachmentID) {
			return model.Attachment{}, "", err
		}
		return model.Attachment{}, "", ErrAttachmentNotFound
	}
	data, err := os.ReadFile(filepath.Join(dir, "meta.json"))
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return model.Attachment{}, "", ErrAttachmentNotFound
		}
		return model.Attachment{}, "", err
	}
	var att model.Attachment
	if err := json.Unmarshal(data, &att); err != nil || !model.ValidAttachment(att) {
		return model.Attachment{}, "", ErrAttachmentNotFound
	}
	blobPath := filepath.Join(dir, "blob")
	info, err := os.Stat(blobPath)
	if err != nil || !info.Mode().IsRegular() || info.Size() != att.Size {
		return model.Attachment{}, "", ErrAttachmentNotFound
	}
	return att, blobPath, nil
}

// ReadAttachmentMeta validates metadata and blob presence/size.
func (s *Store) ReadAttachmentMeta(botID, attachmentID string) (model.Attachment, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	att, _, err := s.readAttachmentMetaUnlocked(botID, attachmentID)
	return att, err
}

// ReadAttachmentChunk reads [offset, offset+limit) from the blob.
func (s *Store) ReadAttachmentChunk(botID, attachmentID string, offset, limit int64) ([]byte, int64, string, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	att, blobPath, err := s.readAttachmentMetaUnlocked(botID, attachmentID)
	if err != nil {
		return nil, 0, "", false, err
	}
	if offset < 0 || offset > att.Size {
		return nil, 0, "", false, ErrAttachmentOffset
	}
	end := offset + limit
	if end > att.Size {
		end = att.Size
	}
	size := int(end - offset)
	data := make([]byte, size)
	if size > 0 {
		f, err := os.Open(blobPath)
		if err != nil {
			return nil, 0, "", false, ErrAttachmentNotFound
		}
		n, readErr := f.ReadAt(data, offset)
		_ = f.Close()
		if readErr != nil && !errors.Is(readErr, io.EOF) {
			return nil, 0, "", false, readErr
		}
		data = data[:n]
	}
	return data, att.Size, att.Mime, offset+int64(len(data)) >= att.Size, nil
}

// ReferencedAttachmentIDs returns attachment ids referenced by any message.
func (s *Store) ReferencedAttachmentIDs(botID string) (map[string]struct{}, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.referencedAttachmentIDsUnlocked(botID)
}

func (s *Store) referencedAttachmentIDsUnlocked(botID string) (map[string]struct{}, error) {
	msgs, err := s.readMessagesUnlocked(botID)
	if err != nil {
		return nil, err
	}
	refs := make(map[string]struct{})
	for _, msg := range msgs {
		for _, att := range msg.Attachments {
			refs[att.ID] = struct{}{}
		}
	}
	return refs, nil
}

// DiscardAttachment deletes an unreferenced attachment directory.
func (s *Store) DiscardAttachment(botID, attachmentID string) error {
	dir, err := s.AttachmentDir(botID, attachmentID)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, statErr := os.Stat(dir); statErr != nil {
		if errors.Is(statErr, os.ErrNotExist) {
			return ErrAttachmentNotFound
		}
		return statErr
	}
	refs, err := s.referencedAttachmentIDsUnlocked(botID)
	if err != nil {
		return err
	}
	if _, inUse := refs[attachmentID]; inUse {
		return ErrAttachmentInUse
	}
	if err := os.RemoveAll(dir); err != nil {
		return err
	}
	return nil
}

// GCBotAttachments removes staging dirs and unreferenced attachment dirs older than maxAge.
func (s *Store) GCBotAttachments(botID string, now time.Time, maxAge time.Duration) error {
	base, err := s.AttachmentsDir(botID)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	entries, err := os.ReadDir(base)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return err
	}
	refs, err := s.referencedAttachmentIDsUnlocked(botID)
	if err != nil {
		return err
	}
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		name := entry.Name()
		dir := filepath.Join(base, name)
		if strings.HasPrefix(name, ".staging-") {
			_ = os.RemoveAll(dir)
			continue
		}
		if !model.ValidAttachmentID(name) {
			continue
		}
		if _, inUse := refs[name]; inUse {
			continue
		}
		info, statErr := entry.Info()
		if statErr != nil {
			continue
		}
		if now.Sub(info.ModTime()) > maxAge {
			_ = os.RemoveAll(dir)
		}
	}
	return nil
}
