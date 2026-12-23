package service

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/model"
	"github.com/suj1e/odela/apps/core/internal/store"
)

func attachmentNotFound() *model.Error {
	return model.NewError(model.CodeAttachmentNotFound, model.KindAttachmentNotFound, "attachment not found")
}

func attachmentInvalid(msg string) *model.Error {
	return model.NewError(model.CodeAttachmentInvalid, model.KindAttachmentInvalid, msg)
}

func unsupportedAttachmentType() *model.Error { return unsupportedAttachment() }

func tooManyAttachments() *model.Error {
	return model.NewError(model.CodeTooManyAttachments, model.KindTooManyAttachments, "at most 10 attachments per message")
}

// validateAttachmentRefs resolves attachment ids for one message under the
// bot lock: enforces max 10, unique ids, id format and existing metadata/blob.
func (s *Service) validateAttachmentRefs(meta model.BotMeta, ids []string) ([]model.Attachment, error) {
	if len(ids) == 0 {
		return nil, nil
	}
	if len(ids) > model.MaxAttachmentsPerMessage {
		return nil, tooManyAttachments()
	}
	seen := make(map[string]struct{}, len(ids))
	out := make([]model.Attachment, 0, len(ids))
	for _, id := range ids {
		if !model.ValidAttachmentID(id) {
			return nil, invalidParams("invalid attachment id: " + id)
		}
		if _, dup := seen[id]; dup {
			return nil, invalidParams("duplicate attachment id: " + id)
		}
		seen[id] = struct{}{}
		att, err := s.store.ReadAttachmentMeta(meta.ID, id)
		if err != nil {
			if errors.Is(err, store.ErrAttachmentNotFound) || errors.Is(err, store.ErrInvalidAttachmentID) {
				return nil, attachmentNotFound()
			}
			return nil, err
		}
		out = append(out, att)
	}
	return out, nil
}

func attachmentDeliveryText(text string, atts []model.Attachment, botID, dataDir string) string {
	if len(atts) == 0 {
		return text
	}
	lines := make([]string, 0, len(atts))
	for _, att := range atts {
		blob := filepath.Join(dataDir, "bots", botID, "attachments", att.ID, "blob")
		lines = append(lines, "[附件] "+att.Name+" → "+blob)
	}
	if text == "" {
		return strings.Join(lines, "\n")
	}
	return text + "\n\n" + strings.Join(lines, "\n")
}

// ImportAttachment validates a local source path, sniffs content, copies it
// into the Bot attachment store and returns wire metadata (never the source path).
func (s *Service) ImportAttachment(ctx context.Context, botID, path string) (model.ImportAttachmentResult, error) {
	if path == "" || !filepath.IsAbs(path) {
		return model.ImportAttachmentResult{}, attachmentInvalid("attachment path must be absolute")
	}
	info, err := os.Lstat(path)
	if err != nil {
		return model.ImportAttachmentResult{}, attachmentInvalid("attachment path is not readable")
	}
	if info.Mode()&os.ModeSymlink != 0 || !info.Mode().IsRegular() {
		return model.ImportAttachmentResult{}, attachmentInvalid("attachment path must be a regular non-symlink file")
	}
	if info.Size() == 0 {
		return model.ImportAttachmentResult{}, attachmentInvalid("attachment file is empty")
	}
	if info.Size() > model.MaxAttachmentSize {
		return model.ImportAttachmentResult{}, model.NewError(model.CodeAttachmentTooLarge, model.KindAttachmentTooLarge,
			"attachment exceeds 20 MiB")
	}
	var result model.ImportAttachmentResult
	err = s.withBot(botID, func(meta model.BotMeta) error {
		f, openErr := os.Open(path)
		if openErr != nil {
			return attachmentInvalid("attachment file is not readable")
		}
		data, readErr := io.ReadAll(io.LimitReader(f, model.MaxAttachmentSize+1))
		_ = f.Close()
		if readErr != nil {
			return attachmentInvalid("attachment file is not readable")
		}
		if len(data) == 0 {
			return attachmentInvalid("attachment file is empty")
		}
		if len(data) > model.MaxAttachmentSize {
			return model.NewError(model.CodeAttachmentTooLarge, model.KindAttachmentTooLarge, "attachment exceeds 20 MiB")
		}
		name := cleanAttachmentName(filepath.Base(path))
		mime, kind, sniffErr := sniffAttachmentMime(name, data)
		if sniffErr != nil {
			return sniffErr
		}
		sum := sha256.Sum256(data)
		att := model.Attachment{
			Name: name, Mime: mime, Size: int64(len(data)),
			SHA256: hex.EncodeToString(sum[:]), Kind: kind,
		}
		var saved bool
		for i := 0; i < 32; i++ {
			att.ID = model.NewID("a")
			if !model.ValidAttachmentID(att.ID) {
				continue
			}
			if _, metaErr := s.store.ReadAttachmentMeta(meta.ID, att.ID); !errors.Is(metaErr, store.ErrAttachmentNotFound) {
				continue
			}
			saveErr := s.store.SaveAttachment(meta.ID, att, data)
			if saveErr == nil {
				saved = true
				break
			}
		}
		if !saved {
			return errors.New("unable to allocate unique attachment id")
		}
		result = model.ImportAttachmentResult{Attachment: att}
		return nil
	})
	if err != nil {
		return model.ImportAttachmentResult{}, err
	}
	return result, nil
}

// ReadAttachment returns a bounded base64 chunk of an attachment blob.
func (s *Service) ReadAttachment(ctx context.Context, botID, attachmentID string, offset, limit *int64) (model.AttachmentsReadResult, error) {
	if !model.ValidAttachmentID(attachmentID) {
		return model.AttachmentsReadResult{}, invalidParams("invalid attachmentId")
	}
	off := int64(0)
	if offset != nil {
		if *offset < 0 {
			return model.AttachmentsReadResult{}, invalidParams("offset must be >= 0")
		}
		off = *offset
	}
	lim := int64(model.DefaultAttachmentChunk)
	if limit != nil {
		if *limit < 1 || *limit > model.MaxAttachmentChunk {
			return model.AttachmentsReadResult{}, invalidParams("limit must be between 1 and 1048576")
		}
		lim = *limit
	}
	var result model.AttachmentsReadResult
	err := s.withBot(botID, func(meta model.BotMeta) error {
		data, size, mime, eof, readErr := s.store.ReadAttachmentChunk(meta.ID, attachmentID, off, lim)
		if readErr != nil {
			switch {
			case errors.Is(readErr, store.ErrAttachmentNotFound):
				return attachmentNotFound()
			case errors.Is(readErr, store.ErrAttachmentOffset):
				return invalidParams("offset is out of range")
			case errors.Is(readErr, store.ErrInvalidAttachmentID):
				return invalidParams("invalid attachmentId")
			default:
				return readErr
			}
		}
		result = model.AttachmentsReadResult{
			Data: base64.StdEncoding.EncodeToString(data), Offset: off,
			Size: size, EOF: eof, Mime: mime,
		}
		return nil
	})
	if err != nil {
		return model.AttachmentsReadResult{}, err
	}
	return result, nil
}

// DiscardAttachment deletes an unreferenced attachment directory.
func (s *Service) DiscardAttachment(ctx context.Context, botID, attachmentID string) (model.DiscardAttachmentResult, error) {
	if !model.ValidAttachmentID(attachmentID) {
		return model.DiscardAttachmentResult{}, invalidParams("invalid attachmentId")
	}
	var result model.DiscardAttachmentResult
	err := s.withBot(botID, func(meta model.BotMeta) error {
		discardErr := s.store.DiscardAttachment(meta.ID, attachmentID)
		if discardErr != nil {
			switch {
			case errors.Is(discardErr, store.ErrAttachmentNotFound):
				return attachmentNotFound()
			case errors.Is(discardErr, store.ErrAttachmentInUse):
				return model.NewError(model.CodeAttachmentInUse, model.KindAttachmentInUse,
					"attachment is referenced by a message")
			case errors.Is(discardErr, store.ErrInvalidAttachmentID):
				return invalidParams("invalid attachmentId")
			default:
				return discardErr
			}
		}
		result = model.DiscardAttachmentResult{Discarded: true}
		return nil
	})
	if err != nil {
		return model.DiscardAttachmentResult{}, err
	}
	return result, nil
}
