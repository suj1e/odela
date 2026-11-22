package chat

import (
	"fmt"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

// Official marks, kept in their own colors. OMP's gradient π and Pi's
// tri-color glyph are the identity; the wordmark and tagline stay text.
var ompMark = ui.MustParseSVG([]byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#ed4abf"/><stop offset=".5" stop-color="#9b4dff"/><stop offset="1" stop-color="#5ad8e6"/>
</linearGradient></defs>
<path fill="url(#g)" d="M14 16h36v8H40v32h-8V24h-6v22h-8V24h-4z"/>
</svg>`))

var piMark = ui.MustParseSVG([]byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="150 150 500 500">
<path fill="#F09082" d="M165.29 165.29H517.36V400H400V282.65H165.29Z"/>
<path fill="#4D9ABF" d="M165.29 282.65H282.65V400H400V517.36H282.65V634.72H165.29Z"/>
<path fill="#F1BE58" d="M517.36 400H634.72V634.72H517.36Z"/>
</svg>`))

var odelaMark = ui.MustParseSVG([]byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
<path d="M22.8 7.2A11 11 0 1 0 22.8 24.8"/>
<path d="M20.5 11.2A6.2 6.2 0 1 0 20.5 20.8"/>
<circle cx="25.5" cy="7.5" r="2.4" fill="currentColor" stroke="none"/>
</svg>`))

type welcomeBrand struct {
	mark     *ui.SVG
	official bool
	wordmark string
	tagline  string
	features string
	name     string
}

func (p *Pane) emptyState(c *ui.Context, meta Meta) {
	p.mu.Lock()
	commandCount := len(p.commands)
	core := p.client
	p.mu.Unlock()
	if core == nil || core.Status().State == client.StateDisconnected {
		ui.Column(c).FillWidth().PaddingY(80).Center().Gap(8).Children(func() {
			ui.Text(c, i18n.L("等待 core 连接…")).FontSize(14).Bold().TextColor(colSecondary)
			ui.Text(c, i18n.L("连接后即可开始对话")).FontSize(11.5).TextColor(colTertiary)
		})
		return
	}
	brand := welcomeBrandFor(meta.Harness)
	ui.Column(c).FillWidth().PaddingY(54).Center().Gap(9).Children(func() {
		if brand.official {
			ui.Image(c, brand.mark).Size(46, 46)
		} else {
			ui.Column(c).Size(58, 58).Radius(17).Background(colRaised).
				Border(1, colBorderStrong).AlignItems(ui.Center).Justify(ui.Center).
				Children(func() {
					ui.Icon(c, brand.mark).Size(34, 34).TextColor(colText)
				})
		}
		ui.Text(c, brand.wordmark).FontSize(30).Bold().TextColor(colText)
		ui.Text(c, brand.tagline).Font("monospace").FontSize(10).
			TextColor(colTertiary)
		if brand.features != "" {
			ui.Text(c, brand.features).Font("monospace").FontSize(8.5).
				TextColor(colTertiary)
		}
		ui.Row(c).Gap(6).AlignItems(ui.Center).Children(func() {
			ui.Box(c).Size(6, 6).Radius(999).Background(colSuccess)
			ui.Text(c, brand.name).FontSize(10.5).TextColor(colSecondary)
			if meta.Model != "" {
				ui.Text(c, "· "+meta.Model).FontSize(10.5).TextColor(colTertiary).SingleLine()
			}
		})
		ui.Text(c, i18n.L("输入提示开始对话")).FontSize(12).TextColor(colSecondary)
		if commandCount > 0 {
			ui.Row(c).Gap(5).AlignItems(ui.Center).Children(func() {
				keycap(c, "/")
				ui.Text(c, fmt.Sprintf("%d %s", commandCount, i18n.L("个原生命令"))).
					FontSize(10.5).TextColor(colTertiary)
			})
		}
	})
}

func keycap(c *ui.Context, label string) {
	ui.Text(c, label).Font("monospace").FontSize(10).Bold().
		TextColor(colSecondary).Padding(2, 6).Radius(4).
		Background(colSubtle).Border(1, colBorderStrong)
}

func welcomeBrandFor(harness string) welcomeBrand {
	switch harness {
	case "omp":
		return welcomeBrand{
			mark: ompMark, official: true, wordmark: "omp",
			tagline:  "[ AI CODING AGENT ]",
			features: "MCP · LSP · SUBAGENTS · WEB SEARCH", name: "OMP",
		}
	case "pi":
		return welcomeBrand{
			mark: piMark, official: true, wordmark: "pi",
			tagline:  "minimal coding agent",
			features: "EXTENSIONS · SKILLS · THEMES", name: "Pi",
		}
	default:
		return welcomeBrand{
			mark: odelaMark, wordmark: "odela",
			tagline: "your local agent workspace", name: "core",
		}
	}
}
