// Package media normalizes harness image content into workspace inline images.
//
// v1 keeps image bytes in the message/tool payload so desktop and mobile can
// render without a separate artifact service. The size cap keeps one frame well
// below the local IPC limit; the artifact store can replace this later.
package media

import (
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// MaxInlineImageBase64 caps one image's base64 payload at 12 MiB.
const MaxInlineImageBase64 = 12 << 20

var imageMIMEs = map[string]struct{}{
	"image/png":  {},
	"image/jpeg": {},
	"image/webp": {},
	"image/gif":  {},
	"image/avif": {},
}

// Inline builds a renderable image, returning nil when the payload is invalid,
// too large, or a format the clients do not render directly.
func Inline(data, mimeType, alt string) *protocol.InlineImage {
	data = strings.TrimSpace(data)
	mimeType = normalizeMIME(mimeType)
	if data == "" || len(data) > MaxInlineImageBase64 {
		return nil
	}
	if strings.HasPrefix(data, "data:") {
		comma := strings.IndexByte(data, ',')
		if comma < 0 {
			return nil
		}
		meta := data[len("data:"):comma]
		if semi := strings.IndexByte(meta, ';'); semi >= 0 {
			meta = meta[:semi]
		}
		if mimeType == "" {
			mimeType = normalizeMIME(meta)
		}
		data = data[comma+1:]
	}
	if _, ok := imageMIMEs[mimeType]; !ok {
		return nil
	}
	if len(data) > MaxInlineImageBase64 {
		return nil
	}
	image := &protocol.InlineImage{Data: data, MimeType: mimeType}
	if alt = strings.TrimSpace(alt); alt != "" {
		image.Alt = &alt
	}
	return image
}

// FromObject accepts the common harness image shapes: direct data/mimeType or
// a nested source object (Pi uses source.media_type/source.data).
func FromObject(object map[string]any) *protocol.InlineImage {
	if object == nil {
		return nil
	}
	data, _ := object["data"].(string)
	mimeType, _ := object["mimeType"].(string)
	alt, _ := object["alt"].(string)
	if data == "" || mimeType == "" {
		if source, ok := object["source"].(map[string]any); ok {
			if data == "" {
				data, _ = source["data"].(string)
			}
			if mimeType == "" {
				mimeType, _ = source["media_type"].(string)
			}
			if mimeType == "" {
				mimeType, _ = source["mediaType"].(string)
			}
			if mimeType == "" {
				mimeType, _ = source["mimeType"].(string)
			}
		}
	}
	return Inline(data, mimeType, alt)
}

// WithoutImages removes image blocks from a harness content array while
// preserving text and other blocks. Tool results extract the images first so
// the bounded result payload never duplicates base64 bytes.
func WithoutImages(value any) any {
	content, ok := value.([]any)
	if !ok {
		return value
	}
	kept := make([]any, 0, len(content))
	for _, item := range content {
		if object, ok := item.(map[string]any); ok {
			if kind, _ := object["type"].(string); kind == "image" {
				continue
			}
		}
		kept = append(kept, item)
	}
	return kept
}

// ImagesFromContent extracts image blocks from a harness content array.
func ImagesFromContent(value any) []protocol.InlineImage {
	content, ok := value.([]any)
	if !ok {
		return nil
	}
	images := make([]protocol.InlineImage, 0, len(content))
	for _, item := range content {
		object, ok := item.(map[string]any)
		if !ok {
			continue
		}
		kind, _ := object["type"].(string)
		if kind != "image" {
			continue
		}
		if image := FromObject(object); image != nil {
			images = append(images, *image)
		}
	}
	return images
}

func normalizeMIME(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	if semi := strings.IndexByte(value, ';'); semi >= 0 {
		value = strings.TrimSpace(value[:semi])
	}
	return value
}
