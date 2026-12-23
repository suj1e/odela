package daemontest

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	fakeMaxAttachmentSize = 20 * 1024 * 1024
	fakeDefaultReadLimit  = 512 * 1024
	fakeMaxReadLimit      = 1024 * 1024
)

// validateAttachmentsLocked 校验消息上的 attachments（附件 id 列表）并返回元数据列表。
func (d *FakeDaemon) validateAttachmentsLocked(params map[string]any, botID string) ([]any, *RPCError) {
	raw, exists := params["attachments"]
	if !exists || raw == nil {
		return nil, nil
	}
	list, ok := raw.([]any)
	if !ok {
		return nil, invalidParams("attachments must be an array")
	}
	if len(list) == 0 {
		return nil, invalidParams("attachments must not be empty")
	}
	if len(list) > 10 {
		return nil, rpcError(-32013, "too_many_attachments", "at most 10 attachments per message")
	}
	seen := map[string]bool{}
	out := make([]any, 0, len(list))
	for _, item := range list {
		id, isString := item.(string)
		if !isString || !attachmentIDPattern.MatchString(id) {
			return nil, invalidParams("invalid attachment id")
		}
		if seen[id] {
			return nil, invalidParams("duplicate attachment id: " + id)
		}
		seen[id] = true
		meta, ok := d.attachments[id]
		if !ok || d.attachmentBot[id] != botID {
			return nil, rpcError(-32010, "attachment_not_found", "attachment not found: "+id)
		}
		out = append(out, meta)
	}
	return out, nil
}

func (d *FakeDaemon) importAttachment(params map[string]any) (any, *RPCError) {
	bot, rpcErr := d.resolveBotLocked(str(params["botId"]))
	if rpcErr != nil {
		return nil, rpcErr
	}
	path := str(params["path"])
	if path == "" || !filepath.IsAbs(path) {
		return nil, rpcError(-32015, "attachment_invalid", "attachment path must be absolute")
	}
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() {
		return nil, rpcError(-32015, "attachment_invalid", "attachment path must be a regular file")
	}
	if info.Size() <= 0 {
		return nil, rpcError(-32015, "attachment_invalid", "attachment file is empty")
	}
	if info.Size() > fakeMaxAttachmentSize {
		return nil, rpcError(-32012, "attachment_too_large", "attachment exceeds 20 MiB")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, rpcError(-32015, "attachment_invalid", "attachment file is unreadable")
	}
	mime, kind, ok := detectAttachmentMime(data, filepath.Base(path))
	if !ok {
		return nil, rpcError(-32011, "unsupported_attachment_type", "unsupported attachment type")
	}
	name := cleanAttachmentName(filepath.Base(path))
	d.attSeq++
	id := fmt.Sprintf("a_%012x", d.attSeq)
	sum := sha256.Sum256(data)
	meta := map[string]any{
		"id":     id,
		"name":   name,
		"mime":   mime,
		"size":   len(data),
		"sha256": hex.EncodeToString(sum[:]),
		"kind":   kind,
	}
	botID := str(bot["id"])
	d.attachments[id] = meta
	d.attachmentData[id] = data
	d.attachmentBot[id] = botID
	return map[string]any{"attachment": meta}, nil
}

func detectAttachmentMime(data []byte, filename string) (mime, kind string, ok bool) {
	switch {
	case bytes.HasPrefix(data, []byte{0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a}):
		return "image/png", "image", true
	case bytes.HasPrefix(data, []byte{0xff, 0xd8, 0xff}):
		return "image/jpeg", "image", true
	case bytes.HasPrefix(data, []byte("GIF87a")) || bytes.HasPrefix(data, []byte("GIF89a")):
		return "image/gif", "image", true
	case len(data) >= 12 && string(data[0:4]) == "RIFF" && string(data[8:12]) == "WEBP":
		return "image/webp", "image", true
	case bytes.HasPrefix(data, []byte("%PDF-")):
		return "application/pdf", "file", true
	}
	detected := strings.ToLower(http.DetectContentType(data))
	if strings.HasPrefix(detected, "text/plain") {
		ext := strings.ToLower(filepath.Ext(filename))
		switch ext {
		case ".json":
			if json.Valid(data) {
				return "application/json", "file", true
			}
		case ".csv":
			return "text/csv", "file", true
		case ".md", ".markdown":
			return "text/markdown", "file", true
		}
		return "text/plain", "file", true
	}
	return "", "", false
}

func cleanAttachmentName(name string) string {
	cleaned := strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, name)
	cleaned = strings.TrimSpace(cleaned)
	if cleaned == "" {
		return "file"
	}
	if len(cleaned) > 255 {
		cleaned = cleaned[:255]
		for !utf8.ValidString(cleaned) {
			cleaned = cleaned[:len(cleaned)-1]
		}
	}
	return cleaned
}

func (d *FakeDaemon) readAttachment(params map[string]any) (any, *RPCError) {
	bot, rpcErr := d.resolveBotLocked(str(params["botId"]))
	if rpcErr != nil {
		return nil, rpcErr
	}
	id := str(params["attachmentId"])
	meta, ok := d.attachments[id]
	if !ok || d.attachmentBot[id] != str(bot["id"]) {
		return nil, rpcError(-32010, "attachment_not_found", "attachment not found: "+id)
	}
	offset := 0
	if raw, exists := params["offset"]; exists {
		f, isFloat := raw.(float64)
		if !isFloat || f != math.Trunc(f) || f < 0 {
			return nil, invalidParams("offset must be >= 0")
		}
		offset = int(f)
	}
	limit := fakeDefaultReadLimit
	if raw, exists := params["limit"]; exists {
		f, isFloat := raw.(float64)
		if !isFloat || f != math.Trunc(f) || f < 1 || f > fakeMaxReadLimit {
			return nil, invalidParams("limit must be between 1 and 1048576")
		}
		limit = int(f)
	}
	data := d.attachmentData[id]
	start := offset
	if start > len(data) {
		start = len(data)
	}
	end := start + limit
	if end > len(data) {
		end = len(data)
	}
	chunk := data[start:end]
	return map[string]any{
		"data":   base64.StdEncoding.EncodeToString(chunk),
		"offset": offset,
		"size":   len(data),
		"eof":    offset+len(chunk) >= len(data),
		"mime":   str(meta["mime"]),
	}, nil
}

func (d *FakeDaemon) discardAttachment(params map[string]any) (any, *RPCError) {
	bot, rpcErr := d.resolveBotLocked(str(params["botId"]))
	if rpcErr != nil {
		return nil, rpcErr
	}
	id := str(params["attachmentId"])
	if _, ok := d.attachments[id]; !ok || d.attachmentBot[id] != str(bot["id"]) {
		return nil, rpcError(-32010, "attachment_not_found", "attachment not found: "+id)
	}
	for _, msgs := range d.messages {
		for _, msg := range msgs {
			list, _ := msg["attachments"].([]any)
			for _, item := range list {
				meta, _ := item.(map[string]any)
				if str(meta["id"]) == id {
					return nil, rpcError(-32014, "attachment_in_use", "attachment is in use: "+id)
				}
			}
		}
	}
	delete(d.attachments, id)
	delete(d.attachmentData, id)
	delete(d.attachmentBot, id)
	return map[string]any{"discarded": true}, nil
}
