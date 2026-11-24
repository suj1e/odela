package chat

import (
	"context"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

type modelPickerClient interface {
	ModelPicker(context.Context, string, int) (client.ModelPickerResult, error)
}

// modelControl is the composer's inline model + reasoning state. The whole
// control opens the harness picker; the reasoning badge keeps the current
// level visible while the user is typing.
func (p *Pane) modelControl(c *ui.Context, meta Meta) {
	p.mu.Lock()
	open := p.modelOpen
	p.mu.Unlock()
	b := ui.ButtonBase(c).Height(24).Padding(0, 4, 0, 8).Radius(999).
		Border(1, colBorderStrong).Background(colSubtle).
		AlignItems(ui.Center).Gap(6).Label("Model")
	if open {
		b.Border(1.5, colFocus)
	}
	b.Children(func() {
		ui.Text(c, modelLabel(meta.Model)).FontSize(10.5).TextColor(colSecondary).
			MaxWidth(210).SingleLine().Ellipsis("…")
		ui.Box(c).Height(18).Padding(0, 5).Radius(999).Background(colSelected).
			AlignItems(ui.Center).Children(func() {
			ui.Text(c, thinkingLabel(meta.Thinking)).Font("monospace").
				FontSize(9.5).TextColor(colTertiary)
		})
	})
	if b.Clicked() {
		p.mu.Lock()
		wasOpen := p.modelOpen
		p.modelOpen = !wasOpen
		p.modelDraft = meta.Model
		p.mu.Unlock()
		if !wasOpen {
			p.loadModelPicker()
		}
		c.Invalidate()
	}
	p.modelPopover(c, b, meta)
}

// loadModelPicker fetches the harness's ranked catalog once per pane. A
// harness without a picker falls back to the manual model id field.
func (p *Pane) loadModelPicker() {
	p.mu.Lock()
	if p.modelLoading || p.modelLoaded {
		p.mu.Unlock()
		return
	}
	c := p.client
	p.modelLoading = true
	p.modelErr = ""
	p.modelUnsupported = false
	p.mu.Unlock()

	picker, ok := c.(modelPickerClient)
	if !ok {
		p.mu.Lock()
		p.modelLoading = false
		p.modelUnsupported = true
		p.mu.Unlock()
		p.requestFrame()
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		result, err := picker.ModelPicker(ctx, "", 500)
		p.mu.Lock()
		p.modelLoading = false
		if err != nil {
			p.modelErr = err.Error()
			p.modelUnsupported = true
			p.mu.Unlock()
			p.requestFrame()
			return
		}
		p.modelRows = result.Rows
		p.modelTotal = result.Total
		p.modelThinking = sliderLevels(result.ThinkingLevels)
		p.modelLevel = result.ThinkingLevel
		p.modelAuto = result.Auto
		p.modelThinkingIndex = float64(indexOfLevel(p.modelThinking, p.modelLevel))
		p.modelLoaded = true
		if len(p.modelRows) == 0 {
			p.modelUnsupported = true
		} else {
			for _, row := range p.modelRows {
				if row.Current {
					p.meta.Model = modelKey(row.Provider, row.ID)
					if len(p.modelThinking) == 0 {
						p.modelThinking = sliderLevels(row.Thinking)
					}
					if p.modelLevel == "" {
						p.modelLevel = row.ThinkingLevel
					}
					break
				}
			}
		}
		p.mu.Unlock()
		p.requestFrame()
	}()
}

func sliderLevels(levels []string) []string {
	out := make([]string, 0, len(levels))
	for _, level := range levels {
		if level != "auto" {
			out = append(out, level)
		}
	}
	return out
}

func indexOfLevel(levels []string, level string) int {
	for i, candidate := range levels {
		if candidate == level {
			return i
		}
	}
	return 0
}

func modelKey(provider, id string) string {
	provider = strings.TrimSpace(provider)
	id = strings.TrimSpace(id)
	if provider == "" {
		return id
	}
	return provider + "/" + id
}

func (p *Pane) modelPopover(c *ui.Context, anchor ui.Element, meta Meta) {
	ui.PopoverBase(c, anchor, &p.modelOpen, func(panel ui.Element) {
		p.mu.Lock()
		loading := p.modelLoading
		unsupported := p.modelUnsupported
		errText := p.modelErr
		rows := append([]client.ModelPickerRow(nil), p.modelRows...)
		total := p.modelTotal
		showAll := p.modelShowAll
		levels := append([]string(nil), p.modelThinking...)
		level := p.modelLevel
		auto := p.modelAuto
		index := p.modelThinkingIndex
		p.mu.Unlock()

		panel.Width(360).AttachTo(anchor, ui.AnchorTopStart, ui.AnchorBottomStart).
			Margin(6, 0, 0, 0).Padding(8).Gap(6).Radius(12).
			Background(colRaised).Border(1, colBorderStrong)
		panel.Children(func() {
			if loading && len(rows) == 0 {
				ui.Text(c, i18n.L("正在加载模型…")).FontSize(11).TextColor(colTertiary).Padding(8, 4)
				return
			}
			if unsupported || len(rows) == 0 {
				p.manualModelFields(c, meta, errText)
				return
			}
			visible := len(rows)
			if !showAll && visible > 4 {
				visible = 4
			}
			selectedKey := meta.Model
			ui.Scroll(c).FillWidth().MaxHeight(260).Children(func() {
				ui.Column(c).FillWidth().Gap(1).Children(func() {
					for i := range visible {
						p.modelRow(c, rows[i], i, selectedKey)
					}
				})
			})
			if !showAll && total > visible {
				more := ui.ButtonBase(c).FillWidth().Height(30).Padding(0, 7).Radius(6).
					Gap(6).AlignItems(ui.Center).Label("更多模型")
				more.Children(func() {
					ui.Text(c, i18n.L("更多模型")).FontSize(11.5).TextColor(colSecondary)
					ui.Spacer(c).Grow(1)
					ui.Text(c, strconv.Itoa(total)).Font("monospace").
						FontSize(9.5).TextColor(colTertiary)
					ui.Icon(c, shell.Glyph("caret")).Size(10, 10).TextColor(colTertiary)
				})
				if more.Hovered() {
					more.Background(colHover)
				}
				if more.Clicked() {
					p.mu.Lock()
					p.modelShowAll = true
					p.mu.Unlock()
					c.Invalidate()
				}
			}
			ui.Box(c).FillWidth().Height(1).Background(colBorder).Margin(3, 0)
			p.reasoningControl(c, levels, level, auto, index, meta)
		})
	})
}

func (p *Pane) modelRow(c *ui.Context, row client.ModelPickerRow, index int, selectedKey string) {
	key := modelKey(row.Provider, row.ID)
	selected := key == selectedKey
	name := row.Name
	if name == "" {
		name = row.ID
	}
	b := ui.ButtonBase(c).FillWidth().Height(32).Padding(0, 7).Radius(6).
		Gap(5).AlignItems(ui.Center).Label("Use model " + name)
	if selected {
		b.Background(colSelected)
	} else if b.Hovered() {
		b.Background(colHover)
	}
	b.Children(func() {
		ui.Text(c, name).FontSize(11.5).Bold().TextColor(selectedColor(selected)).SingleLine()
		ui.Spacer(c).Grow(1)
		if selected {
			ui.Text(c, "✓").FontSize(12).TextColor(colWarning)
		} else {
			ui.Text(c, strconv.Itoa(index+1)).Font("monospace").
				FontSize(9.5).TextColor(colTertiary)
		}
	})
	if b.Clicked() {
		p.chooseModel(row, c)
	}
}

func selectedColor(selected bool) ui.Color {
	if selected {
		return colWarning
	}
	return colSecondary
}

func (p *Pane) chooseModel(row client.ModelPickerRow, c *ui.Context) {
	key := modelKey(row.Provider, row.ID)
	p.setModel(key)
	p.mu.Lock()
	p.modelThinking = sliderLevels(row.Thinking)
	p.modelLevel = row.ThinkingLevel
	p.modelThinkingIndex = float64(indexOfLevel(p.modelThinking, p.modelLevel))
	auto := p.modelAuto
	currentLevel := p.meta.Thinking
	p.mu.Unlock()
	if !auto && row.ThinkingLevel != "" && row.ThinkingLevel != currentLevel {
		p.setThinking(row.ThinkingLevel)
	}
	c.Invalidate()
}

func (p *Pane) manualModelFields(c *ui.Context, meta Meta, errText string) {
	ui.Text(c, "Model").FontSize(11).Bold().TextColor(colText)
	ui.Text(c, modelLabel(meta.Model)).FontSize(10.5).TextColor(colTertiary).
		MaxWidth(330).SingleLine().Ellipsis("…")
	ui.TextInput(c, &p.modelDraft).FillWidth().FontSize(11.5)
	if errText != "" {
		message := i18n.L("模型目录不可用，手动输入 provider/modelId")
		switch {
		case strings.Contains(errText, "harness process is not running"):
			message = i18n.L("会话未运行，先发送消息或重启应用后再选择模型")
		case strings.Contains(errText, "executable file not found"):
			message = i18n.L("找不到 OMP，请检查启动环境 PATH")
		}
		ui.Text(c, message).FontSize(9.5).TextColor(colTertiary).MaxWidth(330)
	}
	ui.Row(c).FillWidth().Justify(ui.End).Children(func() {
		if ui.Button(c, "设置").FontSize(10.5).Clicked() {
			p.setModel(p.modelDraft)
			p.mu.Lock()
			p.modelOpen = false
			p.mu.Unlock()
			c.Invalidate()
		}
	})
	ui.Box(c).FillWidth().Height(1).Background(colBorder).Margin(3, 0)
	ui.Text(c, i18n.L("推理等级")).FontSize(9.5).TextColor(colTertiary)
	ui.Row(c).FillWidth().Gap(3).Wrap().Children(func() {
		for _, option := range []string{"off", "low", "medium", "high"} {
			active := strings.EqualFold(meta.Thinking, option)
			b := ui.ButtonBase(c).Height(21).Padding(0, 6).Radius(5).
				Label("Reasoning " + thinkingLabel(option))
			if active {
				b.Background(colSelected)
			}
			b.Children(func() {
				ui.Text(c, thinkingLabel(option)).FontSize(9.5).TextColor(colSecondary)
			})
			if b.Clicked() {
				p.setThinking(option)
				c.Invalidate()
			}
		}
	})
}

func (p *Pane) reasoningControl(c *ui.Context, levels []string, level string, auto bool, index float64, meta Meta) {
	if len(levels) == 0 {
		return
	}
	title := thinkingLabel(level)
	if auto {
		title = "Auto"
	}
	ui.Row(c).FillWidth().AlignItems(ui.Start).Children(func() {
		ui.Column(c).Grow(1).Gap(2).Children(func() {
			ui.RichText(c, levelSpans(title)...).FontSize(26).LineHeight(1).SingleLine()
			subtitle := i18n.L("推理等级") + " · " + modelLabel(meta.Model)
			if auto {
				subtitle = i18n.L("由模型自动选择")
			}
			ui.Text(c, subtitle).FontSize(9.5).TextColor(colTertiary).
				MaxWidth(270).SingleLine().Ellipsis("…")
		})
		autoDraft := auto
		ui.Row(c).Gap(6).AlignItems(ui.Center).Padding(3, 0, 0, 0).Children(func() {
			ui.Text(c, i18n.L("自动")).FontSize(9.5).TextColor(colTertiary)
			sw := ui.Switch(c, &autoDraft).Label(i18n.L("自动选择推理等级"))
			if sw.Changed() {
				if autoDraft {
					p.setThinking("auto")
				} else {
					p.setThinking(level)
				}
				c.Invalidate()
			}
		})
	})
	indexDraft := index
	s := ui.SliderBase(c, &indexDraft, 0, float64(len(levels)-1)).
		Step(1).Height(26).PaddingX(12).Label("Reasoning level")
	s.Disabled(auto)
	s.Draw(func(paint *ui.Painter, r ui.Rect) {
		track := ui.Rect{X: r.X + 12, Y: r.Y + 5, W: r.W - 24, H: 16}
		if auto {
			paint.Fill(track, colBorderStrong, 8)
		} else {
			paint.FillGradient(track, ui.LinearGradient{
				Stops: []ui.GradientStop{
					{Color: ui.Hex("#cc6d22"), At: 0},
					{Color: ui.Hex("#f0852a"), At: .45},
					{Color: ui.Hex("#ff5f9e"), At: 1},
				},
				Angle: 90,
			}, 8)
			// A few barely-there specks, as the reference slider has.
			for _, at := range []float32{.14, .33, .57, .78} {
				paint.Fill(ui.Rect{X: track.X + track.W*at, Y: track.Y + 6, W: 2, H: 2}, ui.RGBA(255, 255, 255, .55), 1)
			}
		}
		at := float32(0)
		if len(levels) > 1 {
			value := math.Max(0, math.Min(indexDraft, float64(len(levels)-1)))
			at = float32(value) / float32(len(levels)-1)
		}
		x := track.X + track.W*at
		paint.Fill(ui.Rect{X: x - 11, Y: r.Y + 2, W: 22, H: 22}, ui.RGB(255, 255, 255), 11)
	})
	if s.Changed() {
		i := int(math.Round(indexDraft))
		i = max(0, min(i, len(levels)-1))
		level := levels[i]
		p.mu.Lock()
		p.modelLevel = level
		p.modelAuto = false
		p.modelThinkingIndex = float64(i)
		p.mu.Unlock()
		p.setThinking(level)
		c.Invalidate()
	}
	ui.Text(c, thinkingLabel(level)).Font("monospace").FontSize(9.5).
		TextColor(colWarning).Padding(0, 14)
}

func levelSpans(text string) []ui.Span {
	runes := []rune(text)
	out := make([]ui.Span, 0, len(runes))
	from := ui.Hex("#e27724")
	to := ui.Hex("#ff5f9e")
	for i, r := range runes {
		at := float32(0)
		if len(runes) > 1 {
			at = float32(i) / float32(len(runes)-1)
		}
		out = append(out, ui.Span{
			Text: string(r), Size: 26, Weight: 800,
			Color: from.Mix(to, at),
		})
	}
	return out
}
