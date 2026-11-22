package chat

import (
	"encoding/base64"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

type promptImage struct {
	data   string
	mime   string
	bitmap *ui.Bitmap
}

func loadPromptImage(path string) (promptImage, bool) {
	ext := strings.ToLower(filepath.Ext(path))
	switch ext {
	case ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp":
	default:
		return promptImage{}, false
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return promptImage{}, false
	}
	bitmap, err := ui.DecodeBitmap(data)
	if err != nil {
		return promptImage{}, false
	}
	mime := http.DetectContentType(data)
	if !strings.HasPrefix(mime, "image/") {
		mime = "image/" + strings.TrimPrefix(ext, ".")
	}
	return promptImage{
		data: base64.StdEncoding.EncodeToString(data),
		mime: mime, bitmap: bitmap,
	}, true
}

func (p *Pane) imageStrip(c *ui.Context) {
	p.mu.Lock()
	images := append([]promptImage(nil), p.images...)
	p.mu.Unlock()
	if len(images) == 0 {
		return
	}
	ui.Row(c).FillWidth().Gap(8).Wrap().Children(func() {
		for index, image := range images {
			image := image
			index := index
			ui.Column(c).Width(68).Gap(3).Children(func() {
				ui.Image(c, image.bitmap).Size(58, 58).Radius(7)
				ui.Row(c).FillWidth().Gap(3).AlignItems(ui.Center).Children(func() {
					ui.Text(c, "#"+strconv.Itoa(index+1)).FontSize(9.5).Bold().TextColor(colSecondary)
					remove := ui.ButtonBase(c).Size(16, 16).Radius(4).
						AlignItems(ui.Center).Justify(ui.Center).
						Label("Remove image " + strconv.Itoa(index+1))
					remove.Children(func() {
						ui.Icon(c, shell.Glyph("x")).Size(8, 8).TextColor(colTertiary)
					})
					if remove.Clicked() {
						p.removeImage(index)
						c.Invalidate()
					}
				})
			})
		}
	})
}

func (p *Pane) removeImage(index int) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if index >= 0 && index < len(p.images) {
		p.images = append(p.images[:index], p.images[index+1:]...)
	}
}

func (p *Pane) promptImages() []protocol.PromptImage {
	p.mu.Lock()
	defer p.mu.Unlock()
	out := make([]protocol.PromptImage, 0, len(p.images))
	for _, image := range p.images {
		out = append(out, protocol.PromptImage{
			Type: protocol.PromptImageTypeImage, Data: image.data, MimeType: image.mime,
		})
	}
	return out
}
