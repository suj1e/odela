package chat

import (
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

func (p *Pane) composer(c *ui.Context, meta Meta, active, aborted bool) {
	ui.Column(c).FillWidth().Padding(8, 16, 14, 16).Children(func() {
		ui.Column(c).FillWidth().Padding(8).Gap(6).Radius(12).
			Border(1, colBorderStrong).Background(colRaised).Children(func() {
			ui.Row(c).FillWidth().Gap(5).AlignItems(ui.End).Children(func() {
				attach(c)
				ui.TextArea(c, &p.prompt).Grow(1).Height(54).FontSize(14)
			})
			p.metaRow(c, meta, active, aborted)
		})
	})
}

func attach(c *ui.Context) {
	b := ui.ButtonBase(c).Size(28, 28).Radius(999).
		AlignItems(ui.Center).Justify(ui.Center).Label("Attach")
	b.Children(func() {
		ui.Icon(c, shell.Glyph("paperclip")).Size(14, 14).TextColor(colTertiary)
	})
	b.Disabled(true)
}

func (p *Pane) metaRow(c *ui.Context, meta Meta, active, aborted bool) {
	ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Center).Children(func() {
		ui.Row(c).Gap(4).AlignItems(ui.Center).Children(func() {
			ui.Icon(c, shell.Glyph("folder")).Size(11, 11).TextColor(colTertiary)
			ui.Text(c, folderLabel(meta.Folder)).FontSize(10.5).TextColor(colSecondary)
		})
		ui.Text(c, "·").FontSize(10.5).TextColor(colTertiary)
		ui.Row(c).Gap(4).AlignItems(ui.Center).Children(func() {
			ui.Icon(c, shell.Glyph("branch")).Size(11, 11).TextColor(colTertiary)
			ui.Text(c, branchLabel(meta.Branch)).FontSize(10.5).TextColor(colTertiary)
		})
		ui.Spacer(c).Grow(1)
		ui.Text(c, modelLabel(meta.Model)).FontSize(10.5).TextColor(colSecondary)
		ui.Text(c, "·").FontSize(10.5).TextColor(colTertiary)
		ui.Text(c, thinkingLabel(meta.Thinking)).FontSize(10.5).TextColor(colSecondary)
		mic := ui.ButtonBase(c).Size(26, 26).Radius(999).
			AlignItems(ui.Center).Justify(ui.Center).Label("Dictate")
		mic.Children(func() {
			ui.Icon(c, shell.Glyph("mic")).Size(13, 13).TextColor(colTertiary)
		})
		mic.Disabled(true)
		if active {
			stopButton(c, aborted, func() { p.abort() })
		} else {
			sendButton(c, func() { p.send(c) })
		}
	})
}

func sendButton(c *ui.Context, onClick func()) {
	b := ui.ButtonBase(c).Size(26, 26).Radius(999).
		AlignItems(ui.Center).Justify(ui.Center).Background(colText).Label("发送")
	b.Children(func() {
		ui.Icon(c, shell.Glyph("arrow-up")).Size(14, 14).TextColor(colCanvas)
	})
	if b.Clicked() {
		onClick()
	}
}

// stopButton replaces send while a turn is active. It keeps the same size and
// position so an in-flight turn can be stopped without a second control.
func stopButton(c *ui.Context, sent bool, onClick func()) {
	b := ui.ButtonBase(c).Size(26, 26).Radius(999).
		AlignItems(ui.Center).Justify(ui.Center).Background(colDanger).Label("停止")
	b.Children(func() {
		ui.Icon(c, shell.Glyph("stop")).Size(12, 12).TextColor(colCanvas)
	})
	if sent {
		b.Disabled(true)
	}
	if b.Clicked() && !sent {
		onClick()
	}
}

func folderLabel(s string) string {
	if strings.TrimSpace(s) == "" {
		return "odela"
	}
	return s
}

func branchLabel(s string) string {
	if strings.TrimSpace(s) == "" {
		return "无 git 分支"
	}
	return s
}

func modelLabel(s string) string {
	if strings.TrimSpace(s) == "" {
		return "默认模型"
	}
	return s
}

func thinkingLabel(s string) string {
	if strings.TrimSpace(s) == "" {
		return "默认"
	}
	return s
}
