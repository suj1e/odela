package files

import (
	"fmt"
	"path/filepath"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/egoist/mygo/ui/editor"
	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

// filePreview is what the hover card and the centered modal show for one
// file. Reading happens once, through Store.Preview, capped at
// PreviewLimit.
type filePreview struct {
	name      string
	rel       string
	language  string
	text      string
	size      int64
	truncated bool
	binary    bool
	err       string
}

// loadPreview reads path's capped sample and names its language.
func (p *Pane) loadPreview(path string) *filePreview {
	view := &filePreview{
		name:     displayName(path),
		rel:      p.rel(path),
		language: i18n.L("纯文本"),
	}
	if language := editor.LanguageFor(filepath.Base(path)); language != nil {
		view.language = language.Name
	}
	sample, err := p.store.Preview(path)
	if err != nil {
		view.err = err.Error()
		return view
	}
	view.text = sample.Text
	view.size = sample.Size
	view.truncated = sample.Truncated
	view.binary = sample.Binary
	return view
}

// openPreview shows the centered modal for path, rereading it so the modal
// never shows a stale hover sample.
func (p *Pane) openPreview(path string, c *ui.Context) {
	p.previewData = p.loadPreview(path)
	p.previewOpen = true
	p.hoverPath = ""
	p.hoverData = nil
	c.Invalidate()
}

// forgetHover drops the cached hover sample, as refresh and save do.
func (p *Pane) forgetHover() {
	p.hoverPath = ""
	p.hoverData = nil
}

// hoverPreview draws the prototype's small read-only card beside the row.
func (p *Pane) hoverPreview(c *ui.Context, row ui.Element, path string) {
	if p.hoverPath != path || p.hoverData == nil {
		p.hoverPath = path
		p.hoverData = p.loadPreview(path)
	}
	data := p.hoverData
	ui.Overlay(c, func() {
		card := ui.Column(c).Width(300).Padding(9, 11).Gap(7).Radius(9).
			BorderWidth(1).BorderColor(colBorderStrong).Background(colSurfaceRaised).
			Shadow(0, 14, 32, 0, ui.RGBA(0, 0, 0, 0.45)).Clip().IgnoreInput(true)
		card.AttachTo(row, ui.AnchorLeft, ui.AnchorRight).MarginEnd(10)
		card.Children(func() {
			ui.Row(c).FillWidth().Gap(8).AlignItems(ui.Baseline).Children(func() {
				ui.Text(c, data.name).FontSize(11.5).Bold().TextColor(colText).SingleLine()
				ui.Text(c, data.rel).Font("monospace").FontSize(9.5).
					TextColor(colTextTertiary).SingleLine()
			})
			p.hoverPreviewBody(c, data)
		})
	})
}

func (p *Pane) hoverPreviewBody(c *ui.Context, data *filePreview) {
	switch {
	case data.err != "":
		ui.Text(c, "无法预览："+data.err).FontSize(10.5).TextColor(colDanger)
	case data.binary:
		ui.Text(c, "二进制文件 · "+formatBytes(data.size)).FontSize(10.5).
			TextColor(colTextTertiary)
	default:
		text := previewLines(data.text, 6)
		if text == "" {
			text = i18n.L("（空文件）")
		}
		ui.Text(c, text).Font("monospace").FontSize(10.5).LineHeight(1.55).
			TextColor(colTextSecondary).NoWrap().Clip().MaxHeight(108)
		if data.truncated {
			ui.Text(c, "仅显示前 "+formatBytes(PreviewLimit)).FontSize(9.5).
				TextColor(colTextTertiary)
		}
	}
}

// previewModal is the centered dialog: name, language, path, capped text,
// and a close action. DialogBase handles Escape and a click outside.
func (p *Pane) previewModal(c *ui.Context) {
	if !p.previewOpen || p.previewData == nil {
		return
	}
	data := p.previewData
	modal := ui.DialogBase(c, &p.previewOpen, func(backdrop, panel ui.Element) {
		backdrop.Background(ui.RGBA(0, 0, 0, 0.55))
		panel.Width(660).MaxWidthPercent(90).Radius(14).Clip().
			BorderWidth(1).BorderColor(colBorderStrong).
			Background(colSurfaceRaised).
			Shadow(0, 24, 60, 0, ui.RGBA(0, 0, 0, 0.5))
		ui.Row(c).FillWidth().Padding(12, 14).Gap(8).AlignItems(ui.Center).
			BorderWidth(0, 0, 1, 0).BorderColor(colBorder).Children(func() {
			ui.Text(c, data.name).FontSize(13.5).Bold().TextColor(colText).SingleLine()
			if data.language != "" {
				ui.Text(c, data.language).FontSize(10).TextColor(colTextTertiary)
			}
			ui.Spacer(c).Grow(1)
			if p.action(c, i18n.L("关闭")) {
				p.previewOpen = false
				c.Invalidate()
			}
		})
		ui.Text(c, data.rel).Font("monospace").FontSize(10.5).
			TextColor(colTextTertiary).FillWidth().Padding(8, 14).
			BorderWidth(0, 0, 1, 0).BorderColor(colBorder)
		p.previewModalBody(c, data)
	})
	modal.Label(i18n.L("文件预览"))
}

func (p *Pane) previewModalBody(c *ui.Context, data *filePreview) {
	switch {
	case data.err != "":
		ui.Text(c, "无法预览："+data.err).FontSize(11).TextColor(colDanger).
			Padding(14).FillWidth()
	case data.binary:
		ui.Text(c, "二进制文件 · "+formatBytes(data.size)+"，无法预览。").
			FontSize(11).TextColor(colTextTertiary).Padding(14).FillWidth()
	default:
		text := data.text
		if text == "" {
			text = i18n.L("（空文件）")
		}
		ui.ScrollBoth(c).FillWidth().MaxHeight(420).Padding(14).Children(func() {
			ui.Text(c, text).Font("monospace").FontSize(11.5).LineHeight(1.65).
				TextColor(colTextSecondary).NoWrap()
		})
		if data.truncated {
			ui.Text(c, fmt.Sprintf("仅显示前 %s（共 %s）。",
				formatBytes(PreviewLimit), formatBytes(data.size))).
				FontSize(9.5).TextColor(colTextTertiary).Padding(0, 14, 10, 14).
				FillWidth()
		}
	}
}

// previewLines returns the first max lines of text, with long lines and a
// longer file shortened for the hover card.
func previewLines(text string, maxLines int) string {
	text = strings.ReplaceAll(text, "\r\n", "\n")
	text = strings.ReplaceAll(text, "\r", "\n")
	lines := strings.Split(text, "\n")
	more := len(lines) > maxLines
	if more {
		lines = lines[:maxLines]
	}
	for i, line := range lines {
		if runes := []rune(line); len(runes) > 160 {
			lines[i] = string(runes[:160]) + "…"
		}
	}
	out := strings.Join(lines, "\n")
	if more {
		out += "\n…"
	}
	return out
}

func formatBytes(n int64) string {
	switch {
	case n >= 1<<20:
		return fmt.Sprintf("%.1f MB", float64(n)/(1<<20))
	case n >= 1<<10:
		return fmt.Sprintf("%.1f KB", float64(n)/(1<<10))
	default:
		return fmt.Sprintf("%d B", n)
	}
}
