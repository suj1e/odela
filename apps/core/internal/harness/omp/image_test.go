package omp

import "testing"

// Official shape: https://omp.sh/docs/session-format#message-entries
// Image blocks use data (base64) and mimeType; persisted sessions may use blob refs.
const ompTestPNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nGQAAAAASUVORK5CYII="

func TestOMPImageContentUsesDocumentedShape(t *testing.T) {
	image := ompImage(omContent{Type: "image", Data: ompTestPNG, MimeType: "image/png"})
	if image == nil || image.Data != ompTestPNG || image.MimeType != "image/png" {
		t.Fatalf("image = %#v", image)
	}
}

func TestOMPToolResultImageContent(t *testing.T) {
	images := toolResultImages([]byte(`{"content":[{"type":"image","data":"` + ompTestPNG + `","mimeType":"image/png"}]}`))
	if len(images) != 1 || images[0].MimeType != "image/png" {
		t.Fatalf("images = %#v", images)
	}
}
