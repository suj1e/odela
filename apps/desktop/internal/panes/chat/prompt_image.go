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
	if !isImagePath(path) {
		return promptImage{}, false
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return promptImage{}, false
	}
	return promptImageFromBytes(data, strings.ToLower(filepath.Ext(path)))
}

// promptImageFromBytes decodes an image already in memory, such as a clipboard
// PNG. ext names the format when the bytes do not carry a detectable MIME type.
func promptImageFromBytes(data []byte, ext string) (promptImage, bool) {
	bitmap, err := ui.DecodeBitmap(data)
	if err != nil {
		return promptImage{}, false
	}
	mime := http.DetectContentType(data)
	if !strings.HasPrefix(mime, "image/") {
		if ext == "" {
			return promptImage{}, false
		}
		mime = "image/" + strings.TrimPrefix(ext, ".")
	}
	return promptImage{
		data: base64.StdEncoding.EncodeToString(data),
		mime: mime, bitmap: bitmap,
	}, true
}

func isImagePath(path string) bool {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp":
		return true
	}
	return false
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
	if index < 0 || index >= len(p.images) {
		return
	}
	p.prompt = renumberImageRefs(p.prompt, index+1)
	p.images = append(p.images[:index], p.images[index+1:]...)
}

func appendImageRef(text string, number int) string {
	if hasImageRef(text, number) {
		return text
	}
	ref := "#" + strconv.Itoa(number)
	if strings.TrimSpace(text) == "" {
		return ref
	}
	if strings.HasSuffix(text, " ") || strings.HasSuffix(text, "\t") || strings.HasSuffix(text, "\n") {
		return text + ref
	}
	return text + " " + ref
}

func hasImageRef(text string, number int) bool {
	for i := 0; i < len(text); {
		n, end, ok := imageRefAt(text, i)
		if ok && n == number {
			return true
		}
		if ok {
			i = end
			continue
		}
		i++
	}
	return false
}

func removeAllImageRefs(text string, count int) string {
	for number := count; number > 0; number-- {
		text = removeImageRef(text, number)
	}
	return text
}

func removeImageRef(text string, number int) string {
	var b strings.Builder
	for i := 0; i < len(text); {
		n, end, ok := imageRefAt(text, i)
		if ok && n == number {
			trimBuilderSpace(&b)
			i = end
			if i < len(text) && (text[i] == ' ' || text[i] == '\t') {
				i++
			}
			continue
		}
		b.WriteByte(text[i])
		i++
	}
	return b.String()
}

func renumberImageRefs(text string, removed int) string {
	var b strings.Builder
	for i := 0; i < len(text); {
		n, end, ok := imageRefAt(text, i)
		if ok && n == removed {
			trimBuilderSpace(&b)
			i = end
			if i < len(text) && (text[i] == ' ' || text[i] == '\t') {
				i++
			}
			continue
		}
		if ok && n > removed {
			b.WriteString("#" + strconv.Itoa(n-1))
			i = end
			continue
		}
		b.WriteByte(text[i])
		i++
	}
	return b.String()
}

func imageRefAt(text string, start int) (int, int, bool) {
	if start >= len(text) || text[start] != '#' {
		return 0, start, false
	}
	end := start + 1
	for end < len(text) && text[end] >= '0' && text[end] <= '9' {
		end++
	}
	if end == start+1 {
		return 0, start, false
	}
	number, err := strconv.Atoi(text[start+1 : end])
	if err != nil {
		return 0, start, false
	}
	return number, end, true
}

func trimBuilderSpace(b *strings.Builder) {
	text := b.String()
	if strings.HasSuffix(text, " ") || strings.HasSuffix(text, "\t") {
		b.Reset()
		b.WriteString(text[:len(text)-1])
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
