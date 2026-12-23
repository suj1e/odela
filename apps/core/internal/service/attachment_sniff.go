package service

import (
	"bytes"
	"encoding/json"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"github.com/suj1e/odela/apps/core/internal/model"
)

var unsafeAttachmentExt = map[string]bool{
	".svg": true, ".html": true, ".htm": true, ".xhtml": true, ".xml": true,
	".js": true, ".mjs": true, ".cjs": true, ".jsx": true, ".ts": true, ".tsx": true,
	".sh": true, ".bash": true, ".zsh": true, ".bat": true, ".cmd": true, ".ps1": true, ".vbs": true,
	".exe": true, ".dll": true, ".so": true, ".dylib": true, ".com": true, ".msi": true,
	".zip": true, ".gz": true, ".tgz": true, ".tar": true, ".rar": true, ".7z": true, ".bz2": true, ".xz": true,
	".jar": true, ".docx": true, ".xlsx": true, ".pptx": true, ".apk": true, ".dmg": true, ".iso": true,
	".woff": true, ".woff2": true, ".ttf": true, ".otf": true,
	".mp3": true, ".wav": true, ".mp4": true, ".mov": true, ".avi": true, ".mkv": true,
}

func hasMagic(data []byte, prefix ...byte) bool {
	return len(data) >= len(prefix) && bytes.Equal(data[:len(prefix)], prefix)
}

func unsupportedAttachment() *model.Error {
	return model.NewError(model.CodeUnsupportedAttachmentType, model.KindUnsupportedAttachmentType,
		"unsupported attachment content type")
}

// sniffAttachmentMime deterministically classifies bytes against the
// conservative whitelist. Unsafe markup/scripts/executables/archives are
// rejected regardless of declared extension.
func sniffAttachmentMime(name string, data []byte) (string, string, error) {
	switch {
	case hasMagic(data, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a):
		return "image/png", model.AttachmentKindImage, nil
	case hasMagic(data, 0xff, 0xd8, 0xff):
		return "image/jpeg", model.AttachmentKindImage, nil
	case bytes.HasPrefix(data, []byte("GIF87a")) || bytes.HasPrefix(data, []byte("GIF89a")):
		return "image/gif", model.AttachmentKindImage, nil
	case len(data) >= 12 && bytes.Equal(data[:4], []byte("RIFF")) && bytes.Equal(data[8:12], []byte("WEBP")):
		return "image/webp", model.AttachmentKindImage, nil
	case bytes.HasPrefix(data, []byte("%PDF-")):
		return "application/pdf", model.AttachmentKindFile, nil
	}
	ext := strings.ToLower(filepath.Ext(name))
	if unsafeAttachmentExt[ext] {
		return "", "", unsupportedAttachment()
	}
	// Reject common executable/archive magic even when extension is misleading.
	if hasMagic(data, 0x7f, 0x45, 0x4c, 0x46) || // ELF
		hasMagic(data, 0x4d, 0x5a) || // MZ
		hasMagic(data, 0x50, 0x4b, 0x03, 0x04) || hasMagic(data, 0x50, 0x4b, 0x05, 0x06) || // zip
		hasMagic(data, 0x1f, 0x8b) || // gzip
		hasMagic(data, 0x52, 0x61, 0x72, 0x21) || // rar
		hasMagic(data, 0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c) || // 7z
		hasMagic(data, 0x42, 0x5a, 0x68) || // bzip2
		hasMagic(data, 0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00) { // xz
		return "", "", unsupportedAttachment()
	}
	trimmed := bytes.TrimSpace(bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf}))
	if bytes.HasPrefix(trimmed, []byte("<")) || bytes.HasPrefix(trimmed, []byte("#!")) {
		return "", "", unsupportedAttachment()
	}
	if !utf8.Valid(data) {
		return "", "", unsupportedAttachment()
	}
	for _, b := range data {
		if b == 0 || (b < 0x20 && b != '\n' && b != '\r' && b != '\t' && b != '\f') {
			return "", "", unsupportedAttachment()
		}
	}
	if len(trimmed) > 0 && (trimmed[0] == '{' || trimmed[0] == '[') {
		if json.Valid(trimmed) {
			return "application/json", model.AttachmentKindFile, nil
		}
		if ext == ".json" {
			return "", "", unsupportedAttachment()
		}
	}
	switch ext {
	case ".md", ".markdown":
		return "text/markdown", model.AttachmentKindFile, nil
	case ".csv", ".tsv":
		return "text/csv", model.AttachmentKindFile, nil
	case ".json":
		return "", "", unsupportedAttachment()
	default:
		return "text/plain", model.AttachmentKindFile, nil
	}
}

func cleanAttachmentName(base string) string {
	base = strings.ReplaceAll(base, "\\", "_")
	base = strings.ReplaceAll(base, "/", "_")
	var b strings.Builder
	for _, r := range base {
		if r < 0x20 || r == 0x7f {
			continue
		}
		b.WriteRune(r)
	}
	name := strings.TrimSpace(b.String())
	runes := []rune(name)
	if len(runes) > 255 {
		runes = runes[:255]
		name = string(runes)
	}
	if name == "" {
		return "attachment"
	}
	return name
}
