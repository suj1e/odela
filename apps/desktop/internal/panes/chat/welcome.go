package chat

import (
	"fmt"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/i18n"
)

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
	label, tagline := harnessBrand(meta.Harness)
	ui.Column(c).FillWidth().PaddingY(66).Center().Gap(10).Children(func() {
		ui.Text(c, strings.ToLower(label)).FontSize(32).Bold().TextColor(colText)
		ui.Text(c, tagline).FontSize(11).TextColor(colTertiary)
		ui.Row(c).Gap(6).AlignItems(ui.Center).Children(func() {
			ui.Box(c).Size(6, 6).Radius(999).Background(colSuccess)
			ui.Text(c, i18n.L("已连接")).FontSize(10.5).TextColor(colSecondary)
			if meta.Model != "" {
				ui.Text(c, "· "+meta.Model).FontSize(10.5).TextColor(colTertiary).SingleLine()
			}
		})
		ui.Text(c, i18n.L("输入提示开始对话")).FontSize(12).TextColor(colSecondary)
		if commandCount > 0 {
			ui.Text(c, fmt.Sprintf("/  %d %s", commandCount, i18n.L("个原生命令"))).
				FontSize(10.5).TextColor(colTertiary)
		}
	})
}

func harnessBrand(harness string) (label, tagline string) {
	switch strings.ToLower(harness) {
	case "omp":
		return "omp", "coding agent"
	case "pi":
		return "pi", "minimal coding agent"
	default:
		return harness, "coding agent"
	}
}
