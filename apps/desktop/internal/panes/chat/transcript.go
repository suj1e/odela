package chat

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/egoist/mygo/ui/markdown"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

func emptyState(c *ui.Context) {
	ui.Column(c).FillWidth().PaddingY(60).Center().Gap(6).Children(func() {
		ui.Text(c, i18n.L("开始对话")).FontSize(14).Bold().TextColor(colSecondary)
		ui.Text(c, i18n.L("输入提示，或用 / 打开命令")).FontSize(11.5).TextColor(colTertiary)
		ui.Text(c, i18n.L("等待 core 事件…")).FontSize(11).TextColor(colTertiary)
	})
}

func (p *Pane) transcriptEntry(c *ui.Context, index int, e entry, now time.Time) {
	switch e.kind {
	case entryUser:
		userBubble(c, e)
	case entryAssistant:
		var actions ui.Element
		msg := ui.Column(c).FillWidth().Gap(6)
		msg.Children(func() {
			markdown.View(c, e.text, nil).FillWidth()
			actions = ui.Row(c).Gap(2).AlignItems(ui.Center)
			actions.Children(func() {
				copyButton(c, e.text)
				if rel := relativeTime(e.at, now); rel != "" {
					ui.Text(c, rel).FontSize(10).TextColor(colTertiary)
				}
			})
		})
		// The row keeps its space and accessibility, and shows on hover or
		// when Tab reaches the copy button.
		if !msg.Hovered() && !msg.FocusWithin() {
			actions.Opacity(0)
		}
	case entryThinking:
		ui.Column(c).FillWidth().Padding(0, 0, 0, 10).Gap(3).
			BorderWidth(0, 0, 0, 2).BorderColor(colBorderStrong).Children(func() {
			header := ui.ButtonBase(c).FillWidth().Height(22).Padding(0, 6).Gap(5).
				Radius(5).AlignItems(ui.Center).Justify(ui.Start).
				Label(fmt.Sprintf("Toggle thinking %d", index+1))
			header.Children(func() {
				icon := ui.Icon(c, shell.Glyph("caret")).Size(10, 10).TextColor(colTertiary)
				if e.expanded {
					icon.Rotate(90)
				}
				ui.Text(c, i18n.L("思考")).FontSize(9.5).Bold().TextColor(colTertiary)
			})
			if header.Hovered() {
				header.Background(colHover)
			}
			if header.Clicked() {
				p.toggleThinking(index)
				c.Invalidate()
			}
			if e.expanded {
				ui.Text(c, e.text).FontSize(12.5).Italic().TextColor(colTertiary)
			}
		})
	case entryTool:
		inputLine, hasInput := toolInputLine(e.toolInput)
		output := toolOutputText(e.toolResult, e.toolPartial)
		if output == "" && e.detail != "" {
			output = e.detail
		}
		if output == "" {
			output = compactJSON(e.toolResult)
		}
		if output == "" {
			output = compactJSON(e.toolPartial)
		}
		outputLines := 0
		if output != "" {
			outputLines = strings.Count(output, "\n") + 1
		}
		ui.Column(c).FillWidth().Padding(7, 10).Radius(8).Gap(4).
			Background(colSubtle).Children(func() {
			header := ui.ButtonBase(c).FillWidth().Height(22).Padding(0, 4).Gap(6).
				Radius(5).AlignItems(ui.Center).Justify(ui.Start).
				Label("Toggle " + e.toolName + " card")
			header.Children(func() {
				icon := ui.Icon(c, shell.Glyph("caret")).Size(10, 10).TextColor(colTertiary)
				if !e.folded {
					icon.Rotate(90)
				}
				ui.Icon(c, shell.Glyph(toolGlyph(e.toolName))).Size(12, 12).
					TextColor(colTertiary)
				ui.Text(c, e.toolName).FontSize(11.5).Bold().TextColor(colText)
				ui.Spacer(c).Grow(1)
				ui.Text(c, toolStatusLabel(e.toolStatus)).FontSize(10.5).
					TextColor(toolStatusColor(e.toolStatus))
			})
			if header.Hovered() {
				header.Background(colHover)
			}
			if header.Clicked() {
				p.toggleFold(index)
				c.Invalidate()
			}
			if e.folded {
				return
			}
			if hasInput {
				lines := 2
				if e.expanded {
					lines = 0
				}
				ui.Text(c, inputLine).Font("monospace").FontSize(10.5).
					TextColor(colSecondary).MaxLines(lines)
			}
			if output != "" {
				ui.Box(c).FillWidth().Height(1).Background(colBorderStrong)
				ui.Text(c, i18n.L("输出")).FontSize(9).Bold().TextColor(colTertiary)
				lines := 5
				if e.expanded {
					lines = 0
				}
				ui.Text(c, output).Font("monospace").FontSize(10.5).
					TextColor(colTertiary).MaxLines(lines)
			}
			if e.expanded {
				if len(e.toolInput) > 0 {
					ui.Text(c, i18n.L("参数")).FontSize(9).Bold().TextColor(colTertiary)
					ui.Text(c, prettyJSON(e.toolInput)).Font("monospace").
						FontSize(10).TextColor(colSecondary)
				}
				if output == "" && len(e.toolResult) > 0 {
					ui.Text(c, i18n.L("结果")).FontSize(9).Bold().TextColor(colTertiary)
					ui.Text(c, prettyJSON(e.toolResult)).Font("monospace").
						FontSize(10).TextColor(colSecondary)
				}
			}
			if len(e.toolInput) > 0 || len(e.toolResult) > 0 || outputLines > 5 {
				toggle := ui.ButtonBase(c).Height(20).Padding(0, 4).Radius(4).
					AlignItems(ui.Center).Gap(4).Label("Toggle " + e.toolName + " details")
				toggle.Children(func() {
					label := i18n.L("展开详情")
					if e.expanded {
						label = i18n.L("收起")
					}
					ui.Text(c, label).FontSize(9.5).TextColor(colTertiary)
					icon := ui.Icon(c, shell.Glyph("caret")).Size(9, 9).TextColor(colTertiary)
					if e.expanded {
						icon.Rotate(90)
					}
				})
				if toggle.Hovered() {
					toggle.Background(colHover)
				}
				if toggle.Clicked() {
					p.toggleTool(index)
					c.Invalidate()
				}
			}
		})
	case entryError:
		ui.Column(c).FillWidth().Padding(8, 10).Radius(8).Gap(2).
			Background(colSubtle).BorderWidth(0, 0, 0, 2).BorderColor(colDanger).Children(func() {
			ui.Text(c, i18n.L("错误")).FontSize(9.5).Bold().TextColor(colDanger)
			ui.Text(c, e.text).FontSize(12).TextColor(colDanger)
		})
	case entryNotice:
		ui.Row(c).FillWidth().Padding(7, 10).Radius(8).Gap(8).
			AlignItems(ui.Center).Background(colSubtle).Children(func() {
			ui.Text(c, i18n.L("等待回答")).FontSize(10).Bold().TextColor(colPrime)
			ui.Text(c, e.text).FontSize(12).TextColor(colSecondary).Grow(1)
		})
	case entryResolved:
		ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Center).Children(func() {
			ui.Box(c).Size(5, 5).Radius(999).Background(colTertiary)
			ui.Text(c, e.text).FontSize(10.5).TextColor(colTertiary)
		})
	}
}

func userBubble(c *ui.Context, e entry) ui.Element {
	return ui.Row(c).FillWidth().Justify(ui.End).Children(func() {
		ui.Box(c).MaxWidthPercent(78).Padding(9, 13).Radius(15, 15, 5, 15).
			Background(colSelected).Children(func() {
			ui.Text(c, e.text).FontSize(14).LineHeight(1.55).TextColor(colText)
		})
	})
}

func runningLine(c *ui.Context) {
	ui.Row(c).FillWidth().Padding(2, 0).Gap(6).AlignItems(ui.Center).Children(func() {
		ui.Box(c).Size(6, 6).Radius(999).Background(colWarning)
		ui.Text(c, i18n.L("正在运行…")).FontSize(11).TextColor(colTertiary)
	})
}

func copyButton(c *ui.Context, text string) {
	b := ui.ButtonBase(c).Size(24, 24).Radius(5).
		AlignItems(ui.Center).Justify(ui.Center).Label("Copy")
	b.Children(func() {
		ui.Icon(c, shell.Glyph("copy")).Size(12, 12).TextColor(colTertiary)
	})
	if b.Hovered() {
		b.Background(colHover)
	}
	if b.Clicked() {
		c.WriteClipboard(text)
	}
}

func relativeTime(at, now time.Time) string {
	if at.IsZero() {
		return ""
	}
	d := now.Sub(at)
	if d < 0 {
		d = 0
	}
	switch {
	case d < time.Minute:
		return "now"
	case d < time.Hour:
		return fmt.Sprintf("%dm", int(d.Minutes()))
	case d < 24*time.Hour:
		return fmt.Sprintf("%dh", int(d.Hours()))
	default:
		return at.Format("Jan 2")
	}
}

func toolStatusLabel(status string) string {
	if status == "" {
		return "running"
	}
	return status
}

func toolStatusColor(status string) ui.Color {
	switch status {
	case string(protocol.ToolStatusCompleted):
		return colSuccess
	case string(protocol.ToolStatusFailed):
		return colDanger
	case string(protocol.ToolStatusCancelled):
		return colTertiary
	default:
		return colWarning
	}
}

// toolInputLine shows the useful part of a tool's arguments before the raw
// JSON: bash gets its command, and other tools get their first meaningful
// string argument.
func toolInputLine(input map[string]interface{}) (string, bool) {
	if len(input) == 0 {
		return "", false
	}
	if command, ok := input["command"].(string); ok && strings.TrimSpace(command) != "" {
		return "$ " + command, true
	}
	for _, key := range []string{"cmd", "query", "path", "url", "pattern", "file", "description"} {
		if value, ok := input[key].(string); ok && strings.TrimSpace(value) != "" {
			return key + ": " + value, true
		}
	}
	keys := make([]string, 0, len(input))
	for key := range input {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	for _, key := range keys {
		if value, ok := input[key].(string); ok && strings.TrimSpace(value) != "" {
			return key + ": " + value, true
		}
	}
	for _, key := range keys {
		switch value := input[key].(type) {
		case float64, bool:
			return fmt.Sprintf("%s: %v", key, value), true
		}
	}
	if raw := compactJSON(input); raw != "" {
		return raw, true
	}
	return "", false
}

func toolOutputText(result, partial map[string]interface{}) string {
	if text := toolText(result); text != "" {
		return text
	}
	return toolText(partial)
}

func toolText(value map[string]interface{}) string {
	if value == nil {
		return ""
	}
	if content, ok := value["content"].([]interface{}); ok {
		var parts []string
		for _, raw := range content {
			item, ok := raw.(map[string]interface{})
			if !ok {
				continue
			}
			kind, _ := item["type"].(string)
			if kind != "" && kind != "text" {
				continue
			}
			if text, ok := item["text"].(string); ok && strings.TrimSpace(text) != "" {
				parts = append(parts, text)
			}
		}
		if len(parts) > 0 {
			return strings.TrimSpace(strings.Join(parts, "\n"))
		}
	}
	for _, key := range []string{"text", "output", "stdout", "stderr", "message", "error"} {
		if text, ok := value[key].(string); ok && strings.TrimSpace(text) != "" {
			return text
		}
	}
	return ""
}

func compactJSON(value map[string]interface{}) string {
	if len(value) == 0 {
		return ""
	}
	raw, err := json.Marshal(value)
	if err != nil {
		return ""
	}
	return string(raw)
}

func prettyJSON(value map[string]interface{}) string {
	raw, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return ""
	}
	return string(raw)
}

func toolGlyph(name string) string {
	switch {
	case strings.Contains(name, "bash"), strings.Contains(name, "shell"),
		strings.Contains(name, "exec"), strings.Contains(name, "terminal"):
		return "terminal"
	case strings.Contains(name, "browser"), strings.Contains(name, "web"),
		strings.Contains(name, "fetch"):
		return "browser"
	case strings.Contains(name, "read"), strings.Contains(name, "write"),
		strings.Contains(name, "edit"), strings.Contains(name, "file"),
		strings.Contains(name, "glob"):
		return "folder"
	case strings.Contains(name, "grep"), strings.Contains(name, "search"):
		return "more"
	default:
		return "bot"
	}
}
