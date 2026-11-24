package chat

import (
	"path"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

// composerToolbar is the quiet control line inside the prompt surface:
// permission, attachment and workspace context on the left; model, reasoning
// and the primary action on the right. It never floats as a second card.
func (p *Pane) composerToolbar(c *ui.Context, meta Meta, active, aborted bool) {
	width, _ := c.Size()
	ui.Row(c).FillWidth().Height(44).Padding(0, 8).Gap(2).
		AlignItems(ui.Center).Children(func() {
		p.permissionControl(c, meta)
		p.attach(c)
		if width >= 700 {
			p.workspaceContext(c, meta)
		}
		ui.Spacer(c).Grow(1)
		p.modelControl(c, meta)
		p.reasoningChip(c, meta)
		p.primaryAction(c, active, aborted)
	})
}

func (p *Pane) primaryAction(c *ui.Context, active, aborted bool) {
	if active {
		stopButton(c, aborted, func() { p.abort() })
		return
	}
	p.mu.Lock()
	empty := strings.TrimSpace(p.prompt) == "" && len(p.images) == 0
	p.mu.Unlock()
	sendButton(c, empty, func() { p.sendText(p.prompt) })
}

func (p *Pane) attach(c *ui.Context) {
	b := ui.ButtonBase(c).Size(28, 28).Radius(7).
		AlignItems(ui.Center).Justify(ui.Center).Label("Attach file")
	b.Tooltip(i18n.T("添加文件", "Attach file"))
	if b.Hovered() {
		b.Background(colHover)
	}
	b.Children(func() {
		ui.Icon(c, shell.Glyph("paperclip")).Size(13, 13).TextColor(colTertiary)
	})
	if b.Clicked() {
		p.attachFile()
	}
}

func (p *Pane) workspaceContext(c *ui.Context, meta Meta) {
	width, _ := c.Size()
	if width < 900 {
		folder := workspaceName(meta.Folder)
		branch := strings.TrimSpace(meta.Branch)
		if branch == "" {
			branch = i18n.L("无 Git 分支")
		}
		p.mu.Lock()
		open := p.onWorkspace
		p.mu.Unlock()
		b := ui.ButtonBase(c).Height(28).Padding(0, 5).Gap(4).
			AlignItems(ui.Center).Label("Workspace context").
			Tooltip(folder + " · " + branch)
		if b.Hovered() {
			b.Background(colHover)
		}
		b.Children(func() {
			ui.Icon(c, shell.Glyph("folder")).Size(11, 11).TextColor(colTertiary)
			ui.Text(c, folder).FontSize(10).TextColor(colSecondary).
				MaxWidth(56).SingleLine().Ellipsis("…")
			ui.Icon(c, shell.Glyph("branch")).Size(11, 11).TextColor(colTertiary)
			ui.Text(c, branch).FontSize(10).TextColor(colTertiary).
				MaxWidth(76).SingleLine().Ellipsis("…")
		})
		if b.Clicked() && open != nil {
			open()
			c.Invalidate()
		}
		return
	}
	p.projectFolder(c, meta)
	p.gitBranch(c, meta)
}

func (p *Pane) projectFolder(c *ui.Context, meta Meta) {
	full := strings.TrimSpace(meta.Folder)
	name := workspaceName(full)
	p.mu.Lock()
	open := p.onWorkspace
	p.mu.Unlock()
	b := ui.ButtonBase(c).Height(28).Padding(0, 6).Radius(7).
		AlignItems(ui.Center).Gap(5).Label("Workspace folder")
	b.Tooltip(full)
	if b.Hovered() || open != nil && b.Pressed() {
		b.Background(colHover)
	}
	b.Children(func() {
		ui.Icon(c, shell.Glyph("folder")).Size(12, 12).TextColor(colTertiary)
		ui.Text(c, name).FontSize(10.5).TextColor(colSecondary).
			MaxWidth(100).SingleLine().Ellipsis("…")
		if open != nil {
			ui.Icon(c, shell.Glyph("caret")).Size(9, 9).TextColor(colTertiary).Rotate(90)
		}
	})
	if b.Clicked() && open != nil {
		open()
		c.Invalidate()
	}
}

func (p *Pane) gitBranch(c *ui.Context, meta Meta) {
	branch := strings.TrimSpace(meta.Branch)
	label := branch
	color := colSecondary
	if label == "" {
		label = i18n.L("无 Git 分支")
		color = colTertiary
	}
	ui.Row(c).Height(28).Padding(0, 6).Gap(5).AlignItems(ui.Center).
		Label("Git branch").Tooltip(branch).Children(func() {
		ui.Icon(c, shell.Glyph("branch")).Size(12, 12).TextColor(colTertiary)
		ui.Text(c, label).FontSize(10.5).TextColor(color).
			MaxWidth(140).SingleLine().Ellipsis("…")
	})
}

func workspaceName(full string) string {
	clean := strings.TrimSpace(strings.ReplaceAll(full, "\\", "/"))
	clean = strings.TrimRight(clean, "/")
	if clean == "" {
		return "odela"
	}
	if name := path.Base(clean); name != "." && name != "/" && name != "" {
		return name
	}
	return "odela"
}

func sendButton(c *ui.Context, disabled bool, onClick func()) {
	b := ui.ButtonBase(c).Size(30, 30).Radius(999).
		AlignItems(ui.Center).Justify(ui.Center).Label(i18n.L("发送"))
	b.Tooltip(i18n.T("发送消息", "Send message"))
	if disabled {
		b.Background(colSelected)
	} else {
		b.Background(colText)
	}
	b.Disabled(disabled)
	b.Children(func() {
		color := colCanvas
		if disabled {
			color = colTertiary
		}
		ui.Icon(c, shell.Glyph("arrow-up")).Size(15, 15).TextColor(color)
	})
	if b.Clicked() && !disabled {
		onClick()
	}
}

// stopButton replaces send while a turn is active. It keeps the same size and
// position so an in-flight turn can be stopped without a second control.
func stopButton(c *ui.Context, sent bool, onClick func()) {
	b := ui.ButtonBase(c).Size(30, 30).Radius(999).
		AlignItems(ui.Center).Justify(ui.Center).Background(colDanger).
		Label(i18n.L("停止")).Tooltip(i18n.T("停止生成", "Stop generating"))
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

// menuRow is the visual vocabulary inside the session menu: a flat,
// full-width menu item, never an outlined form button.
func menuRow(c *ui.Context, label string) ui.Element {
	row := ui.ButtonBase(c).FillWidth().Height(28).Padding(0, 6).Radius(6).
		AlignItems(ui.Center).Justify(ui.Start).Gap(7).Label(label)
	if row.Hovered() {
		row.Background(colHover)
	}
	return row
}

// HeaderActions is the session-tools entry. It lives in the conversation
// header, not in the composer, so the input has no kebab menu.
func (p *Pane) HeaderActions(c *ui.Context) {
	button := ui.ButtonBase(c).Height(24).Padding(0, 7).Radius(6).
		AlignItems(ui.Center).Gap(5).Label(i18n.L("会话工具"))
	button.Children(func() {
		ui.Icon(c, shell.Glyph("grid")).Size(12, 12).TextColor(colTertiary)
		ui.Text(c, i18n.T("会话", "Session")).FontSize(10.5).TextColor(colSecondary)
	})
	p.mu.Lock()
	open := p.composerMoreOpen
	meta := p.meta
	p.mu.Unlock()
	if open {
		button.Background(colHover)
	} else if button.Hovered() {
		button.Background(colHover)
	}
	if button.Clicked() {
		p.mu.Lock()
		p.composerMoreOpen = !p.composerMoreOpen
		p.mu.Unlock()
		c.Invalidate()
	}
	ui.PopoverBase(c, button, &p.composerMoreOpen, func(panel ui.Element) {
		panel.Width(248).AttachTo(button, ui.AnchorBottomEnd, ui.AnchorTopEnd).
			Margin(0, 0, 6, 0).Padding(8).Gap(4).Radius(10).
			Background(colPopover).Border(1, colBorderStrong)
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
