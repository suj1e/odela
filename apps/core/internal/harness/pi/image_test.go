package pi

import (
	"encoding/json"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// Official shape: @earendil-works/pi-ai ImageContent and coding-agent rpc docs.
const piTestPNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nGQAAAAASUVORK5CYII="

func TestPiImageContentUsesDocumentedShape(t *testing.T) {
	image := piImage(piContent{Type: "image", Data: piTestPNG, MimeType: "image/png"})
	if image == nil || image.Data != piTestPNG || image.MimeType != "image/png" {
		t.Fatalf("image = %#v", image)
	}
}

func TestUserMessageKeepsImageParts(t *testing.T) {
	content := json.RawMessage(`[
		{"type":"image","data":"` + piTestPNG + `","mimeType":"image/png"},
		{"type":"text","text":"describe this"}
	]`)
	message, ok := workspaceMessage("session-test", "m1", piMessage{
		Role:    "user",
		Content: content,
	}, nil)
	if !ok || message.Role != protocol.MessageRoleUser {
		t.Fatalf("message = %#v ok=%v", message, ok)
	}
	if len(message.Parts) != 2 || message.Parts[0].Type != protocol.MessagePartTypeImage {
		t.Fatalf("parts = %#v", message.Parts)
	}
	if message.Parts[0].Image == nil || message.Parts[0].Image.Data != piTestPNG {
		t.Fatalf("image = %#v", message.Parts[0].Image)
	}
}
