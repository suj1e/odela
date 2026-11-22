package chat

import (
	"encoding/base64"
	"strings"

	"github.com/egoist/mygo/ui"
)

func (p *Pane) toolImageRow(c *ui.Context, e entry) {
	p.mu.Lock()
	images := append([]*ui.Bitmap(nil), p.toolImages[e.toolID]...)
	p.mu.Unlock()
	for _, image := range images {
		ui.Image(c, image).MaxWidthPercent(100).MaxHeight(280)
	}
}

func toolImages(result map[string]interface{}) []*ui.Bitmap {
	content, ok := result["content"].([]interface{})
	if !ok {
		return nil
	}
	var images []*ui.Bitmap
	for _, raw := range content {
		item, ok := raw.(map[string]interface{})
		if !ok || stringValue(item, "type") != "image" {
			continue
		}
		data := stringValue(item, "data", "base64")
		if strings.HasPrefix(data, "data:") {
			if comma := strings.IndexByte(data, ','); comma >= 0 {
				data = data[comma+1:]
			}
		}
		decoded, err := base64.StdEncoding.DecodeString(data)
		if err != nil {
			continue
		}
		bitmap, err := ui.DecodeBitmap(decoded)
		if err != nil {
			continue
		}
		images = append(images, bitmap)
		if len(images) == 4 {
			break
		}
	}
	return images
}
