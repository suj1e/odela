package chat

import (
	"strings"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/editor"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

func (p *Pane) composer(c *ui.Context, meta Meta, active, aborted bool, height float32) {
	prompt := p.syncComposer()
	slashOpen := strings.HasPrefix(strings.TrimLeft(prompt, " \t"), "/")
	ui.Column(c).FillWidth().Padding(8, 16, 14, 16).Gap(6).Children(func() {
		if slashOpen {
			ui.Row(c).FillWidth().Justify(ui.Center).Children(func() {
				ui.Column(c).WidthPercent(100).MaxWidth(760).Children(func() {
					p.slashMenu(c)
				})
			})
		}
		p.queueStrip(c)
		p.goalCard(c)
		p.btwCard(c)
		ui.Row(c).FillWidth().Justify(ui.Center).Children(func() {
			ui.Column(c).WidthPercent(100).MaxWidth(760).Gap(4).Children(func() {
				surface := ui.Column(c).FillWidth().Padding(8).Gap(6).Radius(14).
					Border(1, colBorderStrong).Background(colRaised)
				files := surface.DroppedFiles()
				if len(files) > 0 {
					p.attachPaths(files)
				}
				if surface.FileDragOver() {
					surface.BorderColor(colPrime)
				}
				surface.Children(func() {
					p.composerGrip(c)
					p.imageStrip(c)
					ui.Row(c).FillWidth().Gap(5).AlignItems(ui.End).Children(func() {
						state := p.composerEditor(c, slashOpen)
						area := editor.View(c, state).Grow(1).Height(height)
						if slashOpen {
							area.Focus(ui.FocusOptions{PreventScroll: true})
						}
						p.showPrediction(state)
						p.primaryAction(c, active, aborted)
					})
				})
				footer := ui.Row(c).FillWidth().Height(30).Gap(5).AlignItems(ui.Center)
				footer.Children(func() {
					p.composerFooter(c, meta, active, aborted)
				})
			})
		})
	})
}

// queueStrip shows pending steering and follow-up text. Actions stay disabled
// until the harness adapter exposes queue editing.
func (p *Pane) queueStrip(c *ui.Context) {
	p.mu.Lock()
	steering := append([]string(nil), p.queueSteering...)
	followUp := append([]string(nil), p.queueFollowUp...)
	p.mu.Unlock()
	if len(steering)+len(followUp) == 0 {
		return
	}
	ui.Row(c).FillWidth().Justify(ui.Center).Children(func() {
		ui.Column(c).WidthPercent(100).MaxWidth(760).Children(func() {
			ui.Row(c).FillWidth().Gap(5).Wrap().Children(func() {
				for _, item := range steering {
					p.queueChip(c, i18n.T("转向", "Steer"), item)
				}
				for _, item := range followUp {
					p.queueChip(c, i18n.T("后续", "Follow-up"), item)
				}
			})
		})
	})
}

func (p *Pane) queueChip(c *ui.Context, label, text string) {
	text = strings.TrimSpace(text)
	if text == "" {
		return
	}
	ui.Row(c).Gap(4).Padding(2, 6).Radius(5).Background(colRaised).
		Border(1, colBorder).Children(func() {
		ui.Text(c, label+" · "+firstLine(text)).FontSize(9.5).
			TextColor(colTertiary).SingleLine()
	})
}

// composerGrip is an invisible top edge: dragging changes the input height,
// a double click resets it, and Up/Down step it while focused. The visible
// handle bar is gone so the input reads as one surface.
func (p *Pane) composerGrip(c *ui.Context) {
	handle := ui.ButtonBase(c).FillWidth().Height(4).
		AlignItems(ui.Center).Justify(ui.Center).
		Cursor(ui.CursorResizeRow).Label("Resize composer")
	if _, dy, ok := handle.Dragged(); ok && dy != 0 {
		p.setComposerHeight(p.composerHeight() - dy)
		c.Invalidate()
	}
	if handle.DoubleClicked() {
		p.setComposerHeight(38)
		c.Invalidate()
	}
	handle.OnShortcut(0, ui.KeyUp, func() {
		p.setComposerHeight(p.composerHeight() + 24)
		c.Invalidate()
	})
	handle.OnShortcut(0, ui.KeyDown, func() {
		p.setComposerHeight(p.composerHeight() - 24)
		c.Invalidate()
	})
}

func (p *Pane) attach(c *ui.Context) {
	b := ui.ButtonBase(c).Size(22, 22).Radius(6).
		AlignItems(ui.Center).Justify(ui.Center).Label("Attach file")
	b.Children(func() {
		ui.Icon(c, shell.Glyph("paperclip")).Size(12, 12).TextColor(colTertiary)
	})
	if b.Clicked() {
		p.attachFile()
	}
}

func sendButton(c *ui.Context, onClick func()) {
	b := ui.ButtonBase(c).Size(26, 26).Radius(999).
		AlignItems(ui.Center).Justify(ui.Center).Background(colText).Label(i18n.L("发送"))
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
		AlignItems(ui.Center).Justify(ui.Center).Background(colDanger).Label(i18n.L("停止"))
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
		return i18n.L("无 git 分支")
	}
	return s
}

func modelLabel(s string) string {
	if strings.TrimSpace(s) == "" {
		return i18n.L("默认模型")
	}
	return s
}

type approvalOption struct {
	label  string
	detail string
	value  string
}

// permissionControl keeps the current policy visible beside the composer.
// It uses the same chip vocabulary as Tree, Goal, and Compact instead of a
// bare label, so a security setting reads as a control rather than metadata.
func (p *Pane) permissionControl(c *ui.Context, meta Meta) {
	p.mu.Lock()
	open := p.permissionOpen
	p.mu.Unlock()
	label := approvalModeLabel(meta.Harness, meta.ApprovalMode)
	b := ui.ButtonBase(c).Height(24).Padding(0, 5).Radius(6).
		AlignItems(ui.Center).Gap(4).Label("Permission mode")
	if open {
		b.Background(colHover)
	} else if b.Hovered() {
		b.Background(colHover)
	}
	b.Children(func() {
		ui.Icon(c, shell.Glyph("shield")).Size(10, 10).
			TextColor(approvalModeColor(meta.ApprovalMode))
		ui.Text(c, label).FontSize(10.5).TextColor(colSecondary).SingleLine()
	})
	if b.Clicked() {
		p.mu.Lock()
		p.permissionOpen = !p.permissionOpen
		p.mu.Unlock()
		c.Invalidate()
	}
	p.permissionPopover(c, b, meta)
}

func (p *Pane) permissionPopover(c *ui.Context, anchor ui.Element, meta Meta) {
	ui.PopoverBase(c, anchor, &p.permissionOpen, func(panel ui.Element) {
		panel.Width(304).AttachTo(anchor, ui.AnchorTopEnd, ui.AnchorBottomEnd).
			Margin(0, 0, 6, 0).Padding(9).Gap(2).Radius(12).
			Background(colRaised).Border(1, colBorderStrong)
		panel.Children(func() {
			ui.Row(c).FillWidth().AlignItems(ui.Center).Gap(6).
				Padding(2, 4, 6, 4).Children(func() {
				ui.Icon(c, shell.Glyph("shield")).Size(12, 12).
					TextColor(colTertiary)
				ui.Text(c, i18n.T("权限模式", "Permission mode")).FontSize(11).
					Bold().TextColor(colText)
				ui.Spacer(c).Grow(1)
				ui.Text(c, approvalModeLabel(meta.Harness, meta.ApprovalMode)).
					FontSize(9.5).TextColor(colTertiary)
			})
			current := approvalModeKey(meta.Harness, meta.ApprovalMode)
			selectedMode := current
			changed := false
			ui.RadioGroup(c, func() {
				for _, option := range approvalModeOptions(meta.Harness) {
					selected := option.value == selectedMode
					row := ui.RadioBase(c, &selectedMode, option.value).
						FillWidth().Padding(6, 7).Radius(7).
						AlignItems(ui.Start).Gap(8).Label(option.label)
					if selected {
						row.Background(colSelected)
					}
					if row.Changed() {
						changed = true
					}
					row.Children(func() {
						dot := colBorderStrong
						if selected {
							dot = colPrime
						}
						ui.Box(c).Size(6, 6).Radius(999).Background(dot).
							Margin(5, 0, 0, 0)
						ui.Column(c).Gap(1).Children(func() {
							ui.Text(c, option.label).FontSize(11).
								TextColor(colText).SingleLine()
							ui.Text(c, option.detail).FontSize(9.5).
								TextColor(colTertiary)
						})
					})
				}
			}).Label("Permission mode")
			if changed || selectedMode != current {
				p.mu.Lock()
				p.permissionOpen = false
				p.mu.Unlock()
				p.setApproval(selectedMode)
				c.Invalidate()
			}
			ui.Text(c, i18n.T("切换权限会重启当前会话。", "Changing permission restarts this session.")).
				FontSize(9).TextColor(colTertiary).Padding(4, 4, 2, 4)
		})
	})
}

// approvalModeOptions lists only policies the harness can actually honor.
// Pi has no cached-approval primitive, so offering "记住" there would lie.
func approvalModeOptions(harness string) []approvalOption {
	options := []approvalOption{
		{label: i18n.L("每次询问"), detail: i18n.L("每个工具调用都确认"), value: "always-ask"},
		{label: i18n.L("每次询问 + 记住"), detail: i18n.L("本会话记住同类调用"), value: "always-ask-cached"},
		{label: i18n.L("读写自动"), detail: i18n.L("编辑自动，其他调用确认"), value: "write"},
		{label: i18n.L("完全访问"), detail: i18n.L("不再确认，谨慎使用"), value: "yolo"},
	}
	if harness != "pi" {
		return options
	}
	return []approvalOption{options[0], options[2], options[3]}
}

func approvalModeKey(harness, mode string) string {
	if harness == "pi" && mode == "always-ask-cached" {
		return "always-ask"
	}
	return mode
}

func approvalModeLabel(harness, mode string) string {
	mode = approvalModeKey(harness, mode)
	for _, option := range approvalModeOptions(harness) {
		if option.value == mode {
			return option.label
		}
	}
	return i18n.L("每次询问")
}

func approvalModeColor(mode string) ui.Color {
	switch mode {
	case "write":
		return colWarning
	case "yolo":
		return colDanger
	default:
		return colTertiary
	}
}
