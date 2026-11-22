package chat

import (
	"fmt"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

// odelaMark is the product's welcome mark: an open agent loop with one node
// separating from the orbit. It is drawn with currentColor so the theme owns
// the tone.
var odelaMark = ui.MustParseSVG([]byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
<path d="M22.8 7.2A11 11 0 1 0 22.8 24.8"/>
<path d="M20.5 11.2A6.2 6.2 0 1 0 20.5 20.8"/>
<circle cx="25.5" cy="7.5" r="2.4" fill="currentColor" stroke="none"/>
</svg>`))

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
	ui.Column(c).FillWidth().PaddingY(58).Center().Gap(10).Children(func() {
		ui.Column(c).Size(58, 58).Radius(17).Background(colRaised).
			Border(1, colBorderStrong).AlignItems(ui.Center).Justify(ui.Center).
			Children(func() {
				ui.Icon(c, odelaMark).Size(34, 34).TextColor(colText)
			})
		ui.Text(c, "odela").FontSize(28).Bold().TextColor(colText)
		ui.Text(c, i18n.L("你的本地 agent 工作台")).FontSize(11.5).TextColor(colTertiary)
		ui.Row(c).Gap(6).AlignItems(ui.Center).Children(func() {
			ui.Box(c).Size(6, 6).Radius(999).Background(colSuccess)
			ui.Text(c, harnessName(meta.Harness)).FontSize(10.5).TextColor(colSecondary)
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

func harnessName(id string) string {
	switch id {
	case "omp":
		return "OMP"
	case "pi":
		return "Pi"
	default:
		if id == "" {
			return "core"
		}
		return id
	}
}
