package chat

import (
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

type approvalOption struct {
	label  string
	detail string
	value  string
}

// permissionControl keeps the live policy visible beside the prompt. It is a
// quiet toolbar chip until opened: security state should be legible, not
// loud.
func (p *Pane) permissionControl(c *ui.Context, meta Meta) {
	p.mu.Lock()
	open := p.permissionOpen
	p.mu.Unlock()
	label := approvalModeLabel(meta.Harness, meta.ApprovalMode)
	width, _ := c.Size()
	maxLabel := float32(130)
	if width < 700 {
		maxLabel = 64
	}
	b := ui.ButtonBase(c).Height(28).Padding(0, 7).Radius(7).
		AlignItems(ui.Center).Gap(5).Label("Permission mode")
	b.Tooltip(i18n.T("权限模式 · "+label, "Permission mode · "+label))
	if open || b.Hovered() {
		b.Background(colHover)
	}
	b.Children(func() {
		ui.Icon(c, shell.Glyph("shield")).Size(12, 12).
			TextColor(approvalModeColor(meta.ApprovalMode))
		if width >= 420 {
			ui.Text(c, label).FontSize(11).TextColor(colSecondary).
				MaxWidth(maxLabel).SingleLine().Ellipsis("…")
		}
		ui.Icon(c, shell.Glyph("caret")).Size(9, 9).TextColor(colTertiary).Rotate(90)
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
		panel.Width(popoverWidth(c, 340)).AttachTo(anchor, ui.AnchorTopEnd, ui.AnchorBottomEnd).
			Margin(8, 0, 0, 0).Padding(10).Gap(2).Radius(12).
			Background(colPopover).Border(1, colBorderStrong).
			Shadow(0, 12, 30, 0, ui.RGBA(0, 0, 0, .30))
		panel.Children(func() {
			ui.Row(c).FillWidth().AlignItems(ui.Center).Gap(7).
				Padding(1, 3, 7, 3).Children(func() {
				ui.Icon(c, shell.Glyph("shield")).Size(13, 13).
					TextColor(approvalModeColor(meta.ApprovalMode))
				ui.Text(c, i18n.T("权限模式", "Permission mode")).FontSize(11.5).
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
						FillWidth().Padding(8, 8).Radius(8).
						AlignItems(ui.Start).Gap(9).Label(option.label)
					if selected {
						row.Background(colSelected)
					} else if row.Hovered() {
						row.Background(colHover)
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
							Margin(6, 0, 0, 0)
						ui.Column(c).Grow(1).Gap(2).Children(func() {
							ui.Text(c, option.label).FontSize(11.5).
								TextColor(colText).SingleLine()
							detailColor := colTertiary
							switch option.value {
							case "write":
								detailColor = colWarning
							case "yolo":
								detailColor = colDanger
							}
							ui.Text(c, option.detail).FontSize(9.5).
								TextColor(detailColor)
						})
						if selected {
							ui.Icon(c, shell.Glyph("check")).Size(13, 13).
								TextColor(colPrime).Margin(3, 0, 0, 0)
						}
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
			ui.Box(c).FillWidth().Height(1).Background(colBorder).Margin(4, 2)
			ui.Text(c, i18n.T("切换权限会重启当前会话。", "Changing permission restarts this session.")).
				FontSize(9).TextColor(colTertiary).Padding(2, 3, 1, 3)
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
