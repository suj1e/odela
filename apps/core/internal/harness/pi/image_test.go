package pi

import "testing"

// Official shape: @earendil-works/pi-ai ImageContent and coding-agent rpc docs.
const piTestPNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nGQAAAAASUVORK5CYII="

func TestPiImageContentUsesDocumentedShape(t *testing.T) {
	image := piImage(piContent{Type: "image", Data: piTestPNG, MimeType: "image/png"})
	if image == nil || image.Data != piTestPNG || image.MimeType != "image/png" {
		t.Fatalf("image = %#v", image)
	}
}
