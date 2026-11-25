package chat

import (
	"strings"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/editor"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/settings"
)

const (
	composerMinInput = 52
	composerLineStep = 21
	composerMaxInput = 220
)

// composer is one prompt surface: the editor, suggestions and the agent
// controls share a single container instead of stacking a second, detached
// button row underneath it.
func (p *Pane) composer(c *ui.Context, meta Meta, active, aborted bool) {
	prompt := p.syncComposer()
	slashOpen := strings.HasPrefix(strings.TrimLeft(prompt, " \t"), "/")
	phase := p.composerBorderPhase(active && !aborted)
	effect := p.workingEffectValue()
	ui.Column(c).FillWidth().Padding(0, 16, 0, 16).Gap(6).Children(func() {
		if slashOpen {
			ui.Row(c).FillWidth().Justify(ui.Center).Children(func() {
				ui.Column(c).WidthPercent(100).MaxWidth(820).Children(func() {
					p.slashMenu(c)
				})
			})
		}
		p.queueStrip(c)
		p.goalCard(c)
		p.btwCard(c)
		p.workingRow(c)
		ui.Row(c).FillWidth().Justify(ui.Center).Children(func() {
			surface := ui.Column(c).FillWidth().MaxWidth(820).Radius(16).
				Background(colComposer)
			if phase.kind == composerBorderWaiting {
				surface.Shadow(0, 0, 16, 0, ui.RGB(255, 173, 85).Alpha(.12))
			} else if phase.kind == composerBorderWorking && effect == settings.WorkingEffectNeon {
				surface.Shadow(0, 0, 18, 0, ui.RGB(167, 139, 250).Alpha(.16))
			}
			files := surface.DroppedFiles()
			if len(files) > 0 {
				p.attachPaths(files)
			}
			surface.Draw(func(paint *ui.Painter, r ui.Rect) {
				p.drawComposerBorder(c, paint, r, phase, effect, surface.FileDragOver())
			})
			// The plane rides the border itself, above the prompt and toolbar.
			surface.DrawOver(func(paint *ui.Painter, r ui.Rect) {
				p.drawWorkingOrbit(c, paint, r, phase, effect)
			})
			surface.Children(func() {
				p.composerGrip(c)
				ui.Column(c).FillWidth().Padding(10, 14, 6, 14).Gap(6).Children(func() {
					p.imageStrip(c)
					p.composerInputArea(c, prompt, slashOpen)
				})
				p.composerToolbar(c, meta, active, aborted)
			})
		})
		ui.Box(c).FillWidth().Height(14)
	})
}

func (p *Pane) composerInputArea(c *ui.Context, prompt string, slashOpen bool) {
	state := p.composerEditor(c, slashOpen)
	p.mu.Lock()
	measured := p.composerMeasure
	p.mu.Unlock()
	floor := p.composerHeight()
	area := editor.View(c, state).Grow(1).
		Height(composerInputHeight(prompt, floor, measured))
	if slashOpen {
		area.Focus(ui.FocusOptions{PreventScroll: true})
	}
	p.showPrediction(state)

	lines := strings.Count(prompt, "\n") + 1
	content := float32(state.LineTop(lines))
	if content > 0 {
		content += 2
	}
	if strings.TrimSpace(prompt) == "" {
		content = 0
	}
	if cap := composerInputCap(floor); content > cap {
		content = cap
	}
	p.mu.Lock()
	changed := !nearlyEqual(content, p.composerMeasure)
	if changed {
		p.composerMeasure = content
	}
	p.mu.Unlock()
	if changed {
		p.requestFrame()
	}
}

func nearlyEqual(a, b float32) bool {
	if a > b {
		return a-b < .5
	}
	return b-a < .5
}

func popoverWidth(c *ui.Context, max float32) float32 {
	width, _ := c.Size()
	if width-24 < max {
		return maxf(240, width-24)
	}
	return max
}

// composerInputHeight grows with the draft and then scrolls inside the
// editor. A manual resize acts as the floor; a measured editor height adds
// wrapped rows that a newline count cannot see.
func composerInputHeight(text string, floor, measured float32) float32 {
	lines := strings.Count(text, "\n") + 1
	height := float32(composerMinInput)
	if lines > 1 {
		height += float32(lines-1) * composerLineStep
	}
	if measured > height {
		height = measured
	}
	if floor > 0 && height < floor {
		height = floor
	}
	if cap := composerInputCap(floor); height > cap {
		height = cap
	}
	return height
}

func composerInputCap(floor float32) float32 {
	cap := float32(composerMaxInput)
	if floor > cap {
		cap = floor
	}
	return cap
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
		ui.Column(c).WidthPercent(100).MaxWidth(820).Children(func() {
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

// composerGrip is an invisible top edge: dragging changes the input floor,
// a double click resets it, and Up/Down step it while focused. The visible
// handle is gone so the surface reads as one input.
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
