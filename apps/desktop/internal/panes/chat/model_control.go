package chat

import (
	"context"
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

// modelControl is the single agent-configuration control: current model,
// current reasoning level, and the popover that owns both. Model and thinking
// are one decision, so they never become two unrelated chips.
func (p *Pane) modelControl(c *ui.Context, meta Meta) {
	p.mu.Lock()
	open := p.modelOpen
	p.mu.Unlock()
	b := ui.ButtonBase(c).Height(28).Padding(0, 7).Radius(7).
		AlignItems(ui.Center).Gap(6).Label("Model")
	b.Tooltip(modelLabel(meta.Model))
	if open || b.Hovered() {
		b.Background(colHover)
	}
	width, _ := c.Size()
	maxModel := float32(150)
	if width < 420 {
		maxModel = 70
	} else if width < 700 {
		maxModel = 78
	}
	b.Children(func() {
		ui.Text(c, p.modelDisplayName(meta.Model)).FontSize(11).TextColor(colSecondary).
			MaxWidth(maxModel).SingleLine().Ellipsis("…")
		caret := ui.Icon(c, shell.Glyph("caret")).Size(9, 9).TextColor(colTertiary)
		if open {
			caret.Rotate(90)
		}
	})
	if b.Clicked() {
		p.mu.Lock()
		wasOpen := p.modelOpen
		p.modelOpen = !wasOpen
		p.reasoningOpen = false
		p.modelDraft = meta.Model
		p.modelQuery = ""
		p.modelShowAll = false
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
		p.modelRecent = result.Recent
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

func shortModelName(model string) string {
	model = strings.TrimSpace(model)
	if model == "" {
		return i18n.L("默认模型")
	}
	if at := strings.LastIndex(model, "/"); at >= 0 && at < len(model)-1 {
		return model[at+1:]
	}
	return model
}

func (p *Pane) modelDisplayName(model string) string {
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, row := range p.modelRows {
		if modelKey(row.Provider, row.ID) == model && strings.TrimSpace(row.Name) != "" {
			return row.Name
		}
	}
	return shortModelName(model)
}

type modelDisplay struct {
	header string
	row    client.ModelPickerRow
}

func (d modelDisplay) isHeader() bool { return d.header != "" }

func modelRowMatches(row client.ModelPickerRow, query string) bool {
	query = strings.ToLower(strings.TrimSpace(query))
	if query == "" {
		return true
	}
	ref := modelKey(row.Provider, row.ID)
	for _, field := range []string{row.Provider, row.ID, row.Name, ref} {
		if strings.Contains(strings.ToLower(field), query) {
			return true
		}
	}
	for _, role := range row.Roles {
		if strings.Contains(strings.ToLower(role.Label), query) {
			return true
		}
	}
	return false
}

// modelDisplayItems keeps recents, provider groups and the expand limit in one
// pure value, so filtering cannot change the underlying model catalog.
func modelDisplayItems(rows []client.ModelPickerRow, recent int, query string, showAll bool) ([]modelDisplay, int) {
	filtered := make([]client.ModelPickerRow, 0, len(rows))
	for _, row := range rows {
		if modelRowMatches(row, query) {
			filtered = append(filtered, row)
		}
	}
	if len(filtered) == 0 {
		return nil, 0
	}
	limit := 8
	if showAll || strings.TrimSpace(query) != "" {
		limit = 0
	}
	items := make([]modelDisplay, 0, len(filtered)+8)
	shown := 0
	hidden := 0
	add := func(row client.ModelPickerRow) {
		if limit > 0 && shown >= limit {
			hidden++
			return
		}
		items = append(items, modelDisplay{row: row})
		shown++
	}
	start := 0
	if strings.TrimSpace(query) == "" && recent > 0 {
		recent = min(recent, len(filtered))
		items = append(items, modelDisplay{header: i18n.L("最近使用")})
		for _, row := range filtered[:recent] {
			add(row)
		}
		start = recent
	}
	if start < len(filtered) {
		title := i18n.L("全部模型")
		if strings.TrimSpace(query) != "" {
			title = i18n.L("搜索结果")
		}
		if start > 0 || len(items) == 0 {
			items = append(items, modelDisplay{header: title})
		}
		groups := make(map[string][]client.ModelPickerRow)
		order := make([]string, 0)
		for _, row := range filtered[start:] {
			provider := strings.TrimSpace(row.Provider)
			if provider == "" {
				provider = i18n.L("其他")
			}
			if _, ok := groups[provider]; !ok {
				order = append(order, provider)
			}
			groups[provider] = append(groups[provider], row)
		}
		for _, provider := range order {
			items = append(items, modelDisplay{header: provider})
			for _, row := range groups[provider] {
				add(row)
			}
		}
	}
	return items, hidden
}

func modelRoleLabel(row client.ModelPickerRow) string {
	parts := make([]string, 0, len(row.Roles))
	for _, role := range row.Roles {
		label := strings.TrimSpace(role.Label)
		if label == "" || role.Auto {
			continue
		}
		parts = append(parts, label)
	}
	if len(parts) == 0 {
		return strings.TrimSpace(row.Role)
	}
	return strings.Join(parts, " · ")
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
		recent := p.modelRecent
		query := p.modelQuery
		p.mu.Unlock()

		panel.Width(popoverWidth(c, 400)).AttachTo(anchor, ui.AnchorTopEnd, ui.AnchorBottomEnd).
			Margin(8, 0, 0, 0).Padding(10).Gap(7).Radius(12).
			Background(colPopover).Border(1, colBorderStrong).
			Shadow(0, 14, 34, 0, ui.RGBA(0, 0, 0, .36))
		panel.Children(func() {
			ui.Row(c).FillWidth().AlignItems(ui.Center).Gap(7).
				Padding(1, 3, 2, 3).Children(func() {
				ui.Text(c, i18n.T("模型", "Model")).FontSize(11.5).
					Bold().TextColor(colText)
				ui.Spacer(c).Grow(1)
				ui.Text(c, p.modelDisplayName(meta.Model)).FontSize(9.5).
					TextColor(colTertiary).MaxWidth(160).SingleLine().Ellipsis("…")
			})
			search := ui.TextInput(c, &p.modelQuery).FillWidth().Height(30).
				FontSize(11.5).Placeholder(i18n.T("搜索模型或 Provider", "Search models or providers")).
				Label(i18n.L("搜索模型")).Search().AutoFocus()
			search.FocusRingColor(colFocus)
			if loading && len(rows) == 0 {
				ui.Text(c, i18n.L("正在加载模型…")).FontSize(11).TextColor(colTertiary).
					Padding(8, 4)
				return
			}
			if unsupported || len(rows) == 0 {
				p.manualModelFields(c, meta, errText)
				return
			}
			items, hidden := modelDisplayItems(rows, recent, query, showAll)
			first := (*client.ModelPickerRow)(nil)
			for i := range items {
				if !items[i].isHeader() {
					row := items[i].row
					first = &row
					break
				}
			}
			if len(items) == 0 {
				ui.Text(c, i18n.T("没有匹配的模型", "No matching models")).FontSize(11).
					TextColor(colTertiary).Padding(8, 4)
			} else {
				height := float32(0)
				for _, item := range items {
					if item.isHeader() {
						height += 24
					} else {
						height += 36
					}
				}
				if height > 280 {
					height = 280
				}
				ui.List(c, &p.modelList, len(items), func(i int) {
					item := items[i]
					if item.isHeader() {
						ui.Text(c, item.header).FontSize(9).TextColor(colTertiary).
							Padding(6, 4, 2, 4).SingleLine()
						return
					}
					p.modelRow(c, item.row, meta.Model)
				}).FillWidth().Height(height)
			}
			if search.Submitted() && first != nil {
				p.chooseModel(*first, c)
				c.Invalidate()
			}
			if hidden > 0 {
				more := ui.ButtonBase(c).FillWidth().Height(30).Padding(0, 7).Radius(6).
					Gap(6).AlignItems(ui.Center).Label(i18n.L("更多模型"))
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
		})
	})
}

// modelRow is one selectable model with provider and routing context under
// the name, so the catalog never needs a second column for classification.
func (p *Pane) modelRow(c *ui.Context, row client.ModelPickerRow, selectedKey string) {
	key := modelKey(row.Provider, row.ID)
	selected := key == selectedKey
	name := row.Name
	if name == "" {
		name = row.ID
	}
	b := ui.ButtonBase(c).FillWidth().Height(36).Padding(0, 7).Radius(7).
		Gap(8).AlignItems(ui.Center).Label("Use model " + name)
	if selected {
		b.Background(colSelected)
	} else if b.Hovered() {
		b.Background(colHover)
	}
	b.Children(func() {
		ui.Column(c).Grow(1).Gap(1).Children(func() {
			ui.Text(c, name).FontSize(11.5).
				TextColor(selectedColor(selected)).SingleLine().Ellipsis("…")
			meta := make([]string, 0, 3)
			if provider := strings.TrimSpace(row.Provider); provider != "" {
				meta = append(meta, provider)
			}
			if role := modelRoleLabel(row); role != "" {
				meta = append(meta, role)
			}
			if row.OverContext {
				meta = append(meta, i18n.L("超出上下文"))
			}
			if len(meta) > 0 {
				ui.Text(c, strings.Join(meta, " · ")).FontSize(9.5).
					TextColor(colTertiary).SingleLine().Ellipsis("…")
			}
		})
		if selected {
			ui.Icon(c, shell.Glyph("check")).Size(13, 13).TextColor(colWarning)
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
	ui.Text(c, i18n.T("模型", "Model")).FontSize(11).Bold().TextColor(colText)
	ui.Text(c, modelLabel(meta.Model)).FontSize(10.5).TextColor(colTertiary).
		MaxWidth(360).SingleLine().Ellipsis("…")
	ui.TextInput(c, &p.modelDraft).FillWidth().FontSize(11.5).
		Placeholder("provider/modelId").Label("Model")
	if errText != "" {
		message := i18n.L("模型目录不可用，手动输入 provider/modelId")
		switch {
		case strings.Contains(errText, "harness process is not running"):
			message = i18n.L("会话未运行，先发送消息或重启应用后再选择模型")
		case strings.Contains(errText, "executable file not found"):
			message = i18n.L("找不到 OMP，请检查启动环境 PATH")
		}
		ui.Text(c, message).FontSize(9.5).TextColor(colTertiary).MaxWidth(360)
	}
	ui.Row(c).FillWidth().Justify(ui.End).Children(func() {
		if ui.Button(c, i18n.L("设置")).FontSize(10.5).Clicked() {
			p.setModel(p.modelDraft)
			p.mu.Lock()
			p.modelOpen = false
			p.mu.Unlock()
			c.Invalidate()
		}
	})
	ui.Box(c).FillWidth().Height(1).Background(colBorder).Margin(3, 0)
	ui.Text(c, i18n.L("推理强度")).FontSize(11).Bold().TextColor(colText)
	p.reasoningSettings(c, []string{"off", "low", "medium", "high"},
		meta.Thinking, false)
}
