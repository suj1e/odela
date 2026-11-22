package chat

import (
	"fmt"
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

type toolKind int

const (
	toolGenericView toolKind = iota
	toolTerminalView
	toolFileView
	toolSearchView
	toolTodoView
	toolTaskView
	toolMemoryView
	toolMediaView
	toolAskView
)

func toolKindOf(name string) toolKind {
	switch name {
	case "bash", "eval", "debug":
		return toolTerminalView
	case "read", "write", "edit", "ast_edit":
		return toolFileView
	case "grep", "glob", "find", "ast_grep", "lsp", "web_search", "github":
		return toolSearchView
	case "todo":
		return toolTodoView
	case "task", "wait", "checkpoint", "rewind", "context_notes", "new_context", "security_scan", "manage_skill":
		return toolTaskView
	case "memory_edit", "retain", "recall", "reflect", "learn":
		return toolMemoryView
	case "browser", "computer", "tts", "generate_image":
		return toolMediaView
	case "ask":
		return toolAskView
	default:
		return toolGenericView
	}
}

func toolSubject(input map[string]interface{}) string {
	for _, key := range []string{"command", "cmd", "path", "file", "url", "query", "pattern", "description", "prompt", "task", "op", "name"} {
		if value, ok := input[key].(string); ok && strings.TrimSpace(value) != "" {
			return strings.TrimSpace(value)
		}
	}
	return ""
}

// toolCard is the one tool presentation: a compact header, a category body,
// then the raw input/result kept behind the existing details toggle.
func (p *Pane) toolCard(c *ui.Context, index int, e entry) {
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
	kind := toolKindOf(e.toolName)
	subject := toolSubject(e.toolInput)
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
				TextColor(toolColor(kind))
			ui.Text(c, toolLabel(e.toolName)).FontSize(11.5).Bold().TextColor(colText)
			if subject != "" && kind != toolTerminalView && kind != toolFileView {
				ui.Text(c, truncate(subject, 72)).FontSize(10.5).TextColor(colTertiary)
			}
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
		p.toolBody(c, kind, e, subject, inputLine, hasInput, output)
		if e.expanded {
			p.toolRawDetails(c, e, output)
		}
		if len(e.toolInput) > 0 || len(e.toolResult) > 0 || output != "" {
			p.toolDetailsToggle(c, index, e)
		}
	})
}

func (p *Pane) toolBody(c *ui.Context, kind toolKind, e entry, subject, inputLine string, hasInput bool, output string) {
	switch kind {
	case toolTerminalView:
		p.toolTerminal(c, e, inputLine, hasInput, output)
	case toolFileView:
		p.toolFile(c, e, subject, output)
	case toolSearchView:
		p.toolSearch(c, e, inputLine, hasInput, output)
	case toolTodoView:
		if p.toolTodo(c, e) {
			return
		}
		p.toolTextBlock(c, e, inputLine, hasInput, output)
	case toolTaskView:
		p.toolTask(c, e, subject, output)
	case toolMemoryView:
		p.toolMemory(c, e, subject, output)
	case toolMediaView:
		p.toolMedia(c, e, subject, output)
	case toolAskView:
		p.toolAsk(c, e)
	default:
		p.toolTextBlock(c, e, inputLine, hasInput, output)
	}
}

func (p *Pane) toolTerminal(c *ui.Context, e entry, inputLine string, hasInput bool, output string) {
	if hasInput {
		ui.Text(c, i18n.L("命令")).FontSize(9).Bold().TextColor(colTertiary)
		p.toolCode(c, e, inputLine, 2)
	}
	if output != "" {
		ui.Box(c).FillWidth().Height(1).Background(colBorderStrong)
		ui.Row(c).FillWidth().AlignItems(ui.Center).Children(func() {
			ui.Text(c, i18n.L("输出")).FontSize(9).Bold().TextColor(colTertiary).Grow(1)
			copyButton(c, output)
		})
		p.toolCode(c, e, output, 5)
	} else if e.toolStatus == string(protocol.ToolStatusRunning) {
		ui.Text(c, i18n.L("等待输出…")).FontSize(10.5).TextColor(colTertiary)
	}
}

func (p *Pane) toolFile(c *ui.Context, e entry, path, output string) {
	if path != "" {
		ui.Row(c).FillWidth().Gap(5).AlignItems(ui.Center).Children(func() {
			ui.Icon(c, shell.Glyph("folder")).Size(11, 11).TextColor(colTertiary)
			ui.Text(c, path).Font("monospace").FontSize(10.5).TextColor(colSecondary).SingleLine()
		})
	}
	before, after, content := toolFilePatch(e.toolInput)
	if before != "" || after != "" {
		p.toolPatch(c, e, before, after)
		return
	}
	if content != "" {
		ui.Text(c, i18n.L("内容")).FontSize(9).Bold().TextColor(colTertiary)
		p.toolCode(c, e, content, 5)
		return
	}
	if output != "" {
		ui.Text(c, i18n.L("输出")).FontSize(9).Bold().TextColor(colTertiary)
		p.toolCode(c, e, output, 5)
	}
}

func (p *Pane) toolSearch(c *ui.Context, e entry, inputLine string, hasInput bool, output string) {
	if hasInput {
		ui.Text(c, inputLine).Font("monospace").FontSize(10.5).TextColor(colSecondary).MaxLines(2)
	}
	if output == "" {
		if e.toolStatus == string(protocol.ToolStatusRunning) {
			ui.Text(c, i18n.L("搜索中…")).FontSize(10.5).TextColor(colTertiary)
		}
		return
	}
	lines := strings.Count(output, "\n") + 1
	ui.Row(c).FillWidth().AlignItems(ui.Center).Children(func() {
		ui.Text(c, i18n.L("结果")).FontSize(9).Bold().TextColor(colTertiary).Grow(1)
		ui.Text(c, fmt.Sprintf("%d %s", lines, i18n.L("行"))).FontSize(9.5).TextColor(colTertiary)
		copyButton(c, output)
	})
	p.toolCode(c, e, output, 5)
}

func (p *Pane) toolTodo(c *ui.Context, e entry) bool {
	phases := todoPhases(e.toolResult)
	if len(phases) == 0 {
		return false
	}
	for _, phase := range phases {
		if phase.name != "" {
			ui.Text(c, phase.name).FontSize(10).Bold().TextColor(colSecondary)
		}
		for _, task := range phase.tasks {
			ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Start).Children(func() {
				ui.Box(c).Size(6, 6).Radius(999).Background(todoColor(task.status))
				ui.Text(c, task.content).FontSize(11).TextColor(colSecondary).FillWidth()
			})
		}
	}
	return true
}

func (p *Pane) toolTask(c *ui.Context, e entry, subject, output string) {
	tasks := taskItems(e.toolInput)
	if len(tasks) > 0 {
		for _, task := range tasks {
			ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Center).Children(func() {
				ui.Box(c).Size(5, 5).Radius(999).Background(colPrime)
				name := task.name
				if name == "" {
					name = "agent"
				}
				ui.Text(c, name).FontSize(10.5).Bold().TextColor(colText)
				if task.agent != "" {
					ui.Text(c, task.agent).FontSize(9.5).TextColor(colTertiary)
				}
				if task.prompt != "" {
					ui.Text(c, task.prompt).FontSize(10.5).TextColor(colSecondary).SingleLine()
				}
			})
		}
	} else if subject != "" {
		ui.Text(c, subject).FontSize(11.5).TextColor(colSecondary).MaxLines(3)
	}
	if output != "" {
		ui.Text(c, i18n.L("结果")).FontSize(9).Bold().TextColor(colTertiary)
		p.toolCode(c, e, output, 5)
	}
}

func (p *Pane) toolAsk(c *ui.Context, e entry) {
	if e.toolStatus == string(protocol.ToolStatusRunning) {
		ui.Text(c, i18n.L("等待表单回答…")).FontSize(10.5).TextColor(colTertiary)
		return
	}
	ui.Text(c, i18n.L("表单已处理")).FontSize(10.5).TextColor(colTertiary)
}

type taskItem struct {
	name, agent, prompt string
}

func taskItems(input map[string]interface{}) []taskItem {
	var items []taskItem
	if tasks, ok := input["tasks"].([]interface{}); ok {
		for _, raw := range tasks {
			value, ok := raw.(map[string]interface{})
			if !ok {
				continue
			}
			items = append(items, taskItem{
				name:   stringValue(value, "name"),
				agent:  stringValue(value, "agent"),
				prompt: stringValue(value, "task", "prompt"),
			})
		}
	}
	if len(items) == 0 {
		name := stringValue(input, "name")
		prompt := stringValue(input, "task", "prompt")
		if name != "" || prompt != "" {
			items = append(items, taskItem{name: name, agent: stringValue(input, "agent"), prompt: prompt})
		}
	}
	return items
}

func (p *Pane) toolMemory(c *ui.Context, e entry, subject, output string) {
	if subject != "" {
		ui.Text(c, subject).FontSize(11.5).TextColor(colSecondary).MaxLines(3)
	}
	if output != "" {
		p.toolCode(c, e, output, 4)
	}
}

func (p *Pane) toolMedia(c *ui.Context, e entry, subject, output string) {
	if subject != "" {
		ui.Text(c, subject).FontSize(11.5).TextColor(colSecondary).MaxLines(3)
	}
	if output != "" {
		p.toolCode(c, e, output, 4)
	}
}

func (p *Pane) toolTextBlock(c *ui.Context, e entry, inputLine string, hasInput bool, output string) {
	if hasInput {
		ui.Text(c, inputLine).Font("monospace").FontSize(10.5).
			TextColor(colSecondary).MaxLines(2)
	}
	if output != "" {
		ui.Box(c).FillWidth().Height(1).Background(colBorderStrong)
		ui.Text(c, i18n.L("输出")).FontSize(9).Bold().TextColor(colTertiary)
		p.toolCode(c, e, output, 5)
	}
}

func (p *Pane) toolPatch(c *ui.Context, e entry, before, after string) {
	ui.Row(c).FillWidth().Gap(8).Children(func() {
		ui.Column(c).Grow(1).FillWidth().Gap(2).Children(func() {
			ui.Text(c, i18n.L("修改前")).FontSize(9).Bold().TextColor(colDanger)
			p.toolCode(c, e, before, 6)
		})
		ui.Column(c).Grow(1).FillWidth().Gap(2).Children(func() {
			ui.Text(c, i18n.L("修改后")).FontSize(9).Bold().TextColor(colSuccess)
			p.toolCode(c, e, after, 6)
		})
	})
}

func (p *Pane) toolCode(c *ui.Context, e entry, text string, lines int) {
	if e.expanded {
		lines = 0
	}
	ui.Text(c, text).Font("monospace").FontSize(10.5).
		TextColor(colTertiary).MaxLines(lines)
}

func (p *Pane) toolRawDetails(c *ui.Context, e entry, output string) {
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

func (p *Pane) toolDetailsToggle(c *ui.Context, index int, e entry) {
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

func toolFilePatch(input map[string]interface{}) (before, after, content string) {
	before = stringValue(input, "old_string", "old", "before")
	after = stringValue(input, "new_string", "new", "after")
	content = stringValue(input, "content", "text")
	return before, after, content
}

func stringValue(input map[string]interface{}, keys ...string) string {
	for _, key := range keys {
		if value, ok := input[key].(string); ok && value != "" {
			return value
		}
	}
	return ""
}

func toolLabel(name string) string {
	switch name {
	case "bash":
		return "Bash"
	case "eval":
		return "Eval"
	case "debug":
		return "Debug"
	case "read":
		return "Read"
	case "write":
		return "Write"
	case "edit":
		return "Edit"
	case "glob":
		return "Glob"
	case "grep":
		return "Grep"
	case "task":
		return "Task"
	case "todo":
		return "Todo"
	default:
		return name
	}
}

func toolColor(kind toolKind) ui.Color {
	switch kind {
	case toolTerminalView:
		return colWarning
	case toolFileView:
		return colPrime
	case toolSearchView:
		return colSecondary
	case toolTodoView:
		return colSuccess
	default:
		return colTertiary
	}
}

type todoPhase struct {
	name  string
	tasks []todoTask
}

type todoTask struct {
	content string
	status  string
}

func todoPhases(result map[string]interface{}) []todoPhase {
	details, ok := result["details"].(map[string]interface{})
	if !ok {
		return nil
	}
	rawPhases, ok := details["phases"].([]interface{})
	if !ok {
		return nil
	}
	phases := make([]todoPhase, 0, len(rawPhases))
	for _, raw := range rawPhases {
		value, ok := raw.(map[string]interface{})
		if !ok {
			continue
		}
		phase := todoPhase{name: stringValue(value, "name")}
		rawTasks, _ := value["tasks"].([]interface{})
		for _, rawTask := range rawTasks {
			task, ok := rawTask.(map[string]interface{})
			if !ok {
				continue
			}
			phase.tasks = append(phase.tasks, todoTask{
				content: stringValue(task, "content"),
				status:  stringValue(task, "status"),
			})
		}
		phases = append(phases, phase)
	}
	return phases
}

func todoColor(status string) ui.Color {
	switch status {
	case "completed":
		return colSuccess
	case "in_progress":
		return colWarning
	case "abandoned":
		return colDanger
	default:
		return colTertiary
	}
}

func truncate(value string, limit int) string {
	if len(value) <= limit {
		return value
	}
	if limit <= 1 {
		return value[:limit]
	}
	return value[:limit-1] + "…"
}
