package media

import (
	"strings"
	"testing"
)

const testPNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nGQAAAAASUVORK5CYII="

func TestInlineAcceptsOfficialImageContent(t *testing.T) {
	image := Inline(testPNG, "image/png", "diagram")
	if image == nil || image.Data != testPNG || image.MimeType != "image/png" {
		t.Fatalf("image = %#v", image)
	}
	if image.Alt == nil || *image.Alt != "diagram" {
		t.Fatalf("alt = %#v", image.Alt)
	}
}

func TestInlineHandlesDataURLAndRejectsUnsafeMIME(t *testing.T) {
	if image := Inline("data:image/png;base64,"+testPNG, "", ""); image == nil || image.Data != testPNG {
		t.Fatalf("data URL image = %#v", image)
	}
	if image := Inline("<svg/>", "image/svg+xml", ""); image != nil {
		t.Fatalf("svg should not render inline: %#v", image)
	}
	if image := Inline(strings.Repeat("A", MaxInlineImageBase64+1), "image/png", ""); image != nil {
		t.Fatalf("oversized image should be dropped")
	}
}

func TestImagesFromOfficialToolContent(t *testing.T) {
	images := ImagesFromContent([]any{
		map[string]any{"type": "text", "text": "done"},
		map[string]any{"type": "image", "data": testPNG, "mimeType": "image/png"},
	})
	if len(images) != 1 || images[0].MimeType != "image/png" {
		t.Fatalf("images = %#v", images)
	}
}
