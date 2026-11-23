package chat

import (
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

func (p *Pane) composer(c *ui.Context, meta Meta, active, aborted bool, height float32) {
	p.mu.Lock()
	prediction := p.prediction
	prompt := p.prompt
	p.mu.Unlock()
	slashOpen := strings.HasPrefix(strings.TrimLeft(prompt, " \t"), "/")
	ui.Column(c).FillWidth().Padding(8, 16, 14, 16).Gap(6).Children(func() {
		if slashOpen {
			ui.Row(c).FillWidth().Justify(ui.Center).Children(func() {
				ui.Column(c).WidthPercent(100).MaxWidth(760).Children(func() {
					p.slashMenu(c)
				})
			})
		}
		ui.Row(c).FillWidth().Justify(ui.Center).Children(func() {
			ui.Column(c).WidthPercent(100).MaxWidth(760).Children(func() {
				card := ui.Column(c).FillWidth().Padding(8).Gap(6).Radius(12).
					Border(1, colBorderStrong).Background(colRaised)
				files := card.DroppedFiles()
				if len(files) > 0 {
					p.attachPaths(files)
				}
				if card.FileDragOver() {
					card.BorderColor(colPrime)
				}
				card.Children(func() {
					p.composerGrip(c)
					if active {
						p.runningIndicator(c)
					}
					p.imageStrip(c)
					ui.Row(c).FillWidth().Gap(5).AlignItems(ui.End).Children(func() {
						area := ui.TextAreaBase(c.Key("chat-composer"), &p.prompt).Grow(1).Height(height).FontSize(14).
							InputMethod(!slashOpen).Label("Message").Placeholder(i18n.L("输入消息，Enter 发送，Shift+Enter 换行；↑↓ 历史；Tab 补全"))
						if slashOpen {
							area.Focus(ui.FocusOptions{PreventScroll: true})
						}
						area.OnShortcut(0, ui.KeyUp, func() {
							if p.moveSlashKey(ui.KeyUp) {
								c.Invalidate()
								return
							}
							if p.historyMove(-1) {
								c.Invalidate()
							}
						})
						area.OnShortcut(0, ui.KeyDown, func() {
							if p.moveSlashKey(ui.KeyDown) {
								c.Invalidate()
								return
							}
							if p.historyMove(1) {
								c.Invalidate()
							}
						})
						area.OnChange(func() {
							p.mu.Lock()
							p.slashIndex = 0
							p.slashDismissed = false
							p.slashScroll = true
							p.mu.Unlock()
							p.schedulePrediction()
							c.Invalidate()
						})
						area.OnTextKey(func(k ui.TextKey) bool {
							switch k.Key {
							case ui.KeyEscape:
								p.mu.Lock()
								slashOpen := strings.HasPrefix(strings.TrimLeft(p.prompt, " \t"), "/") && !p.slashDismissed
								if slashOpen {
									p.slashDismissed = true
								}
								active := p.turnActive
								p.mu.Unlock()
								if slashOpen {
									c.Invalidate()
									return true
								}
								if !active {
									return false
								}
								if time.Since(p.lastEscape) < 500*time.Millisecond {
									p.lastEscape = time.Time{}
									p.abort()
									return true
								}
								p.lastEscape = time.Now()
								return true
							case ui.KeyUp, ui.KeyDown:
								if p.moveSlash(k) {
									return true
								}
								if p.historyStep(k) {
									return true
								}
							case ui.KeyTab:
								if p.completeSlash(k) {
									return true
								}
								if p.acceptPrediction(k) {
									return true
								}
							case ui.KeyEnter:
								if k.Mods&ui.Shift != 0 {
									return false
								}
								if p.completeSlash(k) {
									return true
								}
								text := k.Text()
								if p.sendText(text) {
									k.SetText("")
								}
								return true
							}
							p.schedulePrediction()
							return false
						})
					})
					if prediction != "" {
						ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Center).Children(func() {
							ui.Text(c, "Tab").FontSize(9).Bold().TextColor(colTertiary)
							ui.Text(c, prediction).FontSize(11).TextColor(colTertiary).SingleLine()
						})
					}
					p.metaRow(c, meta, active, aborted)
				})
			})
		})
	})

}

// runningIndicator is the in-composer working state: a pulsing dot and a
// small travelling highlight, so the user sees progress where they type
// instead of a separate transcript row.
func (p *Pane) runningIndicator(c *ui.Context) {
	row := ui.Row(c).FillWidth().Height(15).Gap(6).AlignItems(ui.Center)
	row.Children(func() {
		phase := row.Loop("chat-running", 1500*time.Millisecond, ui.Linear)
		ui.Box(c).Size(6, 6).Radius(999).Background(colWarning).
			Opacity(0.35 + 0.65*phase)
		ui.Text(c, i18n.L("正在运行…")).FontSize(10).TextColor(colTertiary)
		ui.Spacer(c).Grow(1)
		ui.Box(c).Width(64).Height(2).Radius(999).Background(colBorderStrong).ClipX().Children(func() {
			bar := ui.Box(c).Width(18).Height(2).Radius(999).Background(colWarning)
			bar.TranslatePercent(-100+phase*355, 0)
		})
	})
}

// composerGrip is the top handle: dragging changes the input height, a
// double click resets it, and Up/Down step it while focused.
func (p *Pane) composerGrip(c *ui.Context) {
	handle := ui.ButtonBase(c).FillWidth().Height(10).
		AlignItems(ui.Center).Justify(ui.Center).
		Cursor(ui.CursorResizeRow).Label("Resize composer")
	handle.Children(func() {
		ui.Box(c).Width(38).Height(3).Radius(2).Background(colTertiary).Opacity(0.5)
	})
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

func (p *Pane) metaRow(c *ui.Context, meta Meta, active, aborted bool) {
	ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Center).Children(func() {
		p.attach(c)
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
		p.todoButton(c)
		model := ui.ButtonBase(c).Height(20).Padding(0, 6).Radius(5).
			AlignItems(ui.Center).Label("Model")
		model.Children(func() {
			ui.Text(c, modelLabel(meta.Model)).FontSize(10.5).TextColor(colSecondary)
		})
		if model.Clicked() {
			p.refreshMeta()
			p.modelDraft = meta.Model
			p.modelOpen = true
			c.Invalidate()
		}
		p.modelPopover(c, model, meta.Model)
		ui.Text(c, "·").FontSize(10.5).TextColor(colTertiary)
		thinking := ui.ButtonBase(c).Height(20).Padding(0, 6).Radius(5).
			AlignItems(ui.Center).Label("Thinking level")
		thinking.Children(func() {
			ui.Text(c, thinkingLabel(meta.Thinking)).FontSize(10.5).TextColor(colSecondary)
		})
		if thinking.Clicked() {
			p.cycleThinking(meta.Thinking)
		}
		ui.Text(c, "·").FontSize(10.5).TextColor(colTertiary)
		if meta.Harness != "pi" {
			permission := ui.ButtonBase(c).Height(20).Padding(0, 6).Radius(5).
				AlignItems(ui.Center).Label("Permission mode")
			permission.Children(func() {
				ui.Text(c, approvalModeLabel(meta.ApprovalMode)).FontSize(10.5).TextColor(colSecondary)
			})
			permission.Menu(func(m *ui.Menu) {
				for _, option := range approvalModeOptions() {
					if m.Item(option.label).Chosen() {
						p.setApproval(option.value)
					}
				}
			})
			ui.Text(c, "·").FontSize(10.5).TextColor(colTertiary)
		}
		ui.Text(c, contextLabel(meta.ContextTokens, meta.ContextWindow, meta.ContextPercent)).
			FontSize(10.5).TextColor(colTertiary)
		mic := ui.ButtonBase(c).Size(26, 26).Radius(999).
			AlignItems(ui.Center).Justify(ui.Center).Label("Dictate")
		mic.Children(func() {
			ui.Icon(c, shell.Glyph("mic")).Size(13, 13).TextColor(colTertiary)
		})
		mic.Disabled(true)
		if active {
			stopButton(c, aborted, func() { p.abort() })
		} else {
			sendButton(c, func() { p.sendText(p.prompt) })
		}
	})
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

func approvalModeOptions() []struct{ label, value string } {
	return []struct{ label, value string }{
		{i18n.L("每次询问"), "always-ask"},
		{i18n.L("每次询问 + 记住"), "always-ask-cached"},
		{i18n.L("读写自动"), "write"},
		{i18n.L("完全访问"), "yolo"},
	}
}

func approvalModeLabel(mode string) string {
	for _, option := range approvalModeOptions() {
		if option.value == mode {
			return option.label
		}
	}
	return i18n.L("每次询问")
}
