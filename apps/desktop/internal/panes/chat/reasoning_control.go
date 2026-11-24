package chat

import (
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

func (p *Pane) reasoningChip(c *ui.Context, meta Meta) {
	p.mu.Lock()
	open := p.reasoningOpen
	auto := p.modelAuto
	p.mu.Unlock()
	level := thinkingLabel(meta.Thinking)
	if auto || level == "" || level == "—" {
		level = "Auto"
	}
	b := ui.ButtonBase(c).Height(28).Padding(0, 7).Radius(7).
		AlignItems(ui.Center).Gap(5).Label("Reasoning")
	b.Tooltip(i18n.T("推理强度 · "+level, "Reasoning · "+level))
	if open || b.Hovered() {
		b.Background(colHover)
	}
	b.Children(func() {
		ui.Text(c, level).FontSize(10.5).TextColor(colSecondary).SingleLine()
		caret := ui.Icon(c, shell.Glyph("caret")).Size(9, 9).TextColor(colTertiary)
		if open {
			caret.Rotate(90)
		}
	})
	if b.Clicked() {
		p.mu.Lock()
		wasOpen := p.reasoningOpen
		p.reasoningOpen = !wasOpen
		p.modelOpen = false
		p.mu.Unlock()
		if !wasOpen {
			p.loadModelPicker()
		}
		c.Invalidate()
	}
	p.reasoningPopover(c, b, meta)
}

func (p *Pane) reasoningPopover(c *ui.Context, anchor ui.Element, meta Meta) {
	ui.PopoverBase(c, anchor, &p.reasoningOpen, func(panel ui.Element) {
		p.mu.Lock()
		loading := p.modelLoading
		levels := append([]string(nil), p.modelThinking...)
		level := p.modelLevel
		if level == "" {
			level = meta.Thinking
		}
		auto := p.modelAuto || strings.EqualFold(meta.Thinking, "auto")
		p.mu.Unlock()
		panel.Width(popoverWidth(c, 312)).AttachTo(anchor, ui.AnchorTopEnd, ui.AnchorBottomEnd).
			Margin(8, 0, 0, 0).Padding(10).Gap(6).Radius(12).
			Background(colPopover).Border(1, colBorderStrong).
			Shadow(0, 12, 30, 0, ui.RGBA(0, 0, 0, .30))
		panel.Children(func() {
			ui.Row(c).FillWidth().AlignItems(ui.Center).Gap(7).
				Padding(1, 3, 3, 3).Children(func() {
				ui.Text(c, i18n.L("推理强度")).FontSize(11.5).Bold().TextColor(colText)
				ui.Spacer(c).Grow(1)
				current := thinkingLabel(meta.Thinking)
				if auto {
					current = "Auto"
				}
				ui.Text(c, current).FontSize(9.5).
					TextColor(colTertiary)
			})
			if loading && len(levels) == 0 {
				ui.Text(c, i18n.L("正在读取模型配置…")).FontSize(10.5).
					TextColor(colTertiary).Padding(4, 3)
				return
			}
			p.reasoningSettings(c, levels, level, auto)
		})
	})
}

func (p *Pane) reasoningSettings(c *ui.Context, levels []string, level string, auto bool) {
	if len(levels) == 0 {
		ui.Text(c, i18n.L("当前模型不提供推理等级")).FontSize(9.5).
			TextColor(colTertiary).Padding(2, 4)
		return
	}
	ui.Row(c).FillWidth().AlignItems(ui.Center).Gap(8).Children(func() {
		ui.Text(c, i18n.L("自动")).FontSize(10).TextColor(colSecondary)
		ui.Spacer(c).Grow(1)
		autoDraft := auto
		sw := ui.Switch(c, &autoDraft).Label(i18n.L("自动选择推理等级"))
		if sw.Changed() {
			if autoDraft {
				p.setThinking("auto")
			} else {
				chosen := level
				if chosen == "" || chosen == "auto" {
					chosen = levels[0]
				}
				p.setThinking(chosen)
			}
			c.Invalidate()
		}
	})
	ui.Row(c).FillWidth().Gap(3).Wrap().Children(func() {
		for _, candidate := range levels {
			active := !auto && strings.EqualFold(level, candidate)
			b := ui.ButtonBase(c).Height(26).Padding(0, 9).Radius(6).
				Label("Reasoning " + thinkingLabel(candidate))
			if active {
				b.Background(colSelected)
			} else if b.Hovered() {
				b.Background(colHover)
			}
			textColor := colTertiary
			if active {
				textColor = colText
			}
			b.Children(func() {
				ui.Text(c, thinkingLabel(candidate)).FontSize(9.5).
					TextColor(textColor).SingleLine()
			})
			if b.Clicked() {
				p.setThinking(candidate)
				p.mu.Lock()
				p.modelAuto = false
				p.modelLevel = candidate
				p.modelThinkingIndex = float64(indexOfLevel(levels, candidate))
				p.mu.Unlock()
				c.Invalidate()
			}
		}
	})
	if auto {
		ui.Text(c, i18n.T("关闭自动后可手动选择", "Turn off Auto to choose manually")).
			FontSize(9).TextColor(colTertiary).Padding(0, 3)
	}
}
