package chat

import (
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// composerFooter is deliberately outside the input surface. The input owns
// the prompt; permissions, attachments, model and the primary action are a
// separate control line, as in the desktop reference.
func (p *Pane) composerFooter(c *ui.Context, meta Meta, active, aborted bool) {
	p.permissionControl(c, meta)
	p.attach(c)
	p.microphone(c)
	ui.Spacer(c).Grow(1)
	if active {
		p.runningStatus(c, aborted)
	}
	p.modelControl(c, meta)
	p.moreControl(c, meta)
}

func (p *Pane) primaryAction(c *ui.Context, active, aborted bool) {
	if active {
		stopButton(c, aborted, func() { p.abort() })
		return
	}
	sendButton(c, func() { p.sendText(p.prompt) })
}

func (p *Pane) microphone(c *ui.Context) {
	mic := ui.ButtonBase(c).Size(26, 26).Radius(999).
		AlignItems(ui.Center).Justify(ui.Center).Label("Dictate")
	mic.Children(func() {
		ui.Icon(c, shell.Glyph("mic")).Size(13, 13).TextColor(colTertiary)
	})
	mic.Disabled(true)
}

func (p *Pane) runningStatus(c *ui.Context, aborted bool) {
	ui.Row(c).Gap(4).AlignItems(ui.Center).Children(func() {
		color := ui.Color(colWarning)
		text := i18n.L("运行中")
		if aborted {
			color = colDanger
			text = i18n.L("已停止")
		}
		ui.Box(c).Size(5, 5).Radius(999).Background(color)
		ui.Text(c, text).FontSize(9.5).TextColor(colTertiary)
	})
}

// menuRow is the visual vocabulary inside composer More: a flat, full-width
// menu item, never an outlined form button.
func menuRow(c *ui.Context, label string) ui.Element {
	row := ui.ButtonBase(c).FillWidth().Height(28).Padding(0, 6).Radius(6).
		AlignItems(ui.Center).Justify(ui.Start).Gap(7).Label(label)
	if row.Hovered() {
		row.Background(colHover)
	}
	return row
}

// moreControl is the progressive-disclosure home for session tools that are
// not high-frequency enough for the footer.
func (p *Pane) moreControl(c *ui.Context, meta Meta) {
	button := ui.ButtonBase(c).Size(26, 26).Radius(7).
		AlignItems(ui.Center).Justify(ui.Center).Label(i18n.L("更多"))
	button.Children(func() {
		ui.Icon(c, shell.Glyph("more")).Size(13, 13).TextColor(colTertiary)
	})
	if button.Clicked() {
		p.mu.Lock()
		p.composerMoreOpen = !p.composerMoreOpen
		p.mu.Unlock()
		c.Invalidate()
	}
	ui.PopoverBase(c, button, &p.composerMoreOpen, func(panel ui.Element) {
		panel.Width(248).AttachTo(button, ui.AnchorTopEnd, ui.AnchorBottomEnd).
			Margin(0, 0, 6, 0).Padding(8).Gap(4).Radius(10).
			Background(colRaised).Border(1, colBorderStrong)
		panel.Children(func() {
			ui.Text(c, i18n.T("会话", "Session")).FontSize(9.5).
				TextColor(colTertiary).Padding(2, 4, 3, 4)
			p.treeControl(c)
			p.goalControl(c)
			p.compactControl(c)
			p.recapButton(c)
			p.btwHistoryButton(c)
			p.todoButton(c)
			ui.Box(c).FillWidth().Height(1).Background(colBorder).Margin(4, 4)
			ui.Text(c, i18n.T("工作区", "Workspace")).FontSize(9.5).
				TextColor(colTertiary).Padding(2, 4, 3, 4)
			workspaceRow(c, "folder", folderLabel(meta.Folder), colSecondary)
			workspaceRow(c, "branch", branchLabel(meta.Branch), colTertiary)
			workspaceRow(c, "list", contextLabel(meta.ContextTokens, meta.ContextWindow, meta.ContextPercent), colTertiary)
		})
	})
}

func workspaceRow(c *ui.Context, glyph, text string, color ui.Color) {
	ui.Row(c).FillWidth().Gap(6).Padding(2, 4).AlignItems(ui.Center).Children(func() {
		ui.Icon(c, shell.Glyph(glyph)).Size(11, 11).TextColor(colTertiary)
		ui.Text(c, text).FontSize(10.5).TextColor(color).SingleLine().Ellipsis("…")
	})
}
