package model

import (
	"regexp"
	"strings"
	"unicode/utf8"
)

// Attachment is attachment metadata stored in attachments/<id>/meta.json and
// embedded in Message.attachments. Host paths and binary bytes are never part
// of this wire/storage metadata.
type Attachment struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Mime   string `json:"mime"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
	Kind   string `json:"kind"`
}

// Attachment kinds.
const (
	AttachmentKindImage = "image"
	AttachmentKindFile  = "file"
)

// Attachment size/id limits from the contract.
const (
	MaxAttachmentSize        = 20 * 1024 * 1024
	MaxAttachmentsPerMessage = 10
	DefaultAttachmentChunk   = 512 * 1024
	MaxAttachmentChunk       = 1024 * 1024
)

// ReadState is persisted as bots/<id>/read.json.
type ReadState struct {
	LastReadMessageID *string `json:"last_read_message_id"`
	UpdatedAt         string  `json:"updated_at"`
}

// MarkReadResult is the messages.markRead result.
type MarkReadResult struct {
	BotID             string  `json:"botId"`
	LastReadMessageID *string `json:"last_read_message_id"`
	UnreadCount       int     `json:"unread_count"`
}

// ImportAttachmentResult is the attachments.import result.
type ImportAttachmentResult struct {
	Attachment Attachment `json:"attachment"`
}

// AttachmentsReadResult is the attachments.read result.
type AttachmentsReadResult struct {
	Data   string `json:"data"`
	Offset int64  `json:"offset"`
	Size   int64  `json:"size"`
	EOF    bool   `json:"eof"`
	Mime   string `json:"mime"`
}

// DiscardAttachmentResult is the attachments.discard result.
type DiscardAttachmentResult struct {
	Discarded bool `json:"discarded"`
}

var (
	attachmentIDPattern = regexp.MustCompile(`^a_[0-9a-f]{12}$`)
	sha256Pattern       = regexp.MustCompile(`^[0-9a-f]{64}$`)
)

// AllowedMimes is the conservative content-sniffed MIME whitelist.
var AllowedMimes = []string{
	"image/png", "image/jpeg", "image/gif", "image/webp",
	"application/pdf", "text/plain", "text/markdown", "application/json", "text/csv",
}

// ValidAttachmentID reports whether id matches a_ + 12 lowercase hex.
func ValidAttachmentID(id string) bool { return attachmentIDPattern.MatchString(id) }

// ValidMime reports whether mime is in the attachment whitelist.
func ValidMime(mime string) bool {
	for _, allowed := range AllowedMimes {
		if mime == allowed {
			return true
		}
	}
	return false
}

// IsImageMime reports whether mime maps to kind=image.
func IsImageMime(mime string) bool {
	return mime == "image/png" || mime == "image/jpeg" || mime == "image/gif" || mime == "image/webp"
}

// ValidAttachment validates attachment metadata against the contract.
func ValidAttachment(att Attachment) bool {
	if !ValidAttachmentID(att.ID) || !ValidMime(att.Mime) || att.Size < 1 || att.Size > MaxAttachmentSize {
		return false
	}
	if strings.TrimSpace(att.Name) == "" || utf8.RuneCountInString(att.Name) > 255 {
		return false
	}
	if !sha256Pattern.MatchString(att.SHA256) {
		return false
	}
	wantKind := AttachmentKindFile
	if IsImageMime(att.Mime) {
		wantKind = AttachmentKindImage
	}
	return att.Kind == wantKind
}
