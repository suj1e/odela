package chat

import (
	"strings"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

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
	results := taskResults(e.toolResult)
	if len(results) > 0 {
		p.taskResultRows(c, e, results, 0)
	} else if len(taskItems(e.toolInput)) > 0 {
		tasks := taskItems(e.toolInput)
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
	if output != "" && len(results) == 0 {
		ui.Text(c, i18n.L("结果")).FontSize(9).Bold().TextColor(colTertiary)
		p.toolCode(c, e, output, 5)
	}
}

func taskResults(result map[string]interface{}) []taskResult {
	details, ok := result["details"].(map[string]interface{})
	if !ok {
		return nil
	}
	return taskDetailsRows(details, 0)
}

func taskDetailsRows(details map[string]interface{}, depth int) []taskResult {
	if depth > 3 {
		return nil
	}
	raw, ok := details["results"].([]interface{})
	if !ok {
		return nil
	}
	results := make([]taskResult, 0, len(raw))
	for _, item := range raw {
		value, ok := item.(map[string]interface{})
		if !ok {
			continue
		}
		status := "completed"
		if value["aborted"] == true {
			status = "aborted"
		} else if value["error"] != nil && value["error"] != "" {
			status = "failed"
		} else if exit, ok := value["exitCode"].(float64); ok && exit != 0 {
			status = "failed"
		}
		result := taskResult{
			name: stringValue(value, "id"), agent: stringValue(value, "agent"),
			task:   stringValue(value, "task", "assignment"),
			output: stringValue(value, "output"), status: status,
		}
		if extracted, ok := value["extractedToolData"].(map[string]interface{}); ok {
			if nested, ok := extracted["task"].([]interface{}); ok {
				for _, rawDetails := range nested {
					if child, ok := rawDetails.(map[string]interface{}); ok {
						result.children = append(result.children, taskDetailsRows(child, depth+1)...)
					}
				}
			}
		}
		results = append(results, result)
	}
	return results
}

func (p *Pane) taskResultRows(c *ui.Context, e entry, results []taskResult, depth int) {
	for _, result := range results {
		ui.Column(c).FillWidth().Gap(2).Padding(5, 6+float32(depth)*12).Radius(6).
			Background(colRaised).Children(func() {
			ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Center).Children(func() {
				ui.Box(c).Size(5, 5).Radius(999).Background(taskColor(result))
				name := result.name
				if name == "" {
					name = "agent"
				}
				ui.Text(c, name).FontSize(10.5).Bold().TextColor(colText)
				if result.agent != "" {
					ui.Text(c, result.agent).FontSize(9.5).TextColor(colTertiary)
				}
				ui.Spacer(c).Grow(1)
				ui.Text(c, result.status).FontSize(9.5).TextColor(taskColor(result))
			})
			if result.task != "" {
				ui.Text(c, result.task).FontSize(10.5).TextColor(colSecondary).MaxLines(2)
			}
			if result.output != "" && e.expanded {
				p.toolCode(c, e, result.output, 6)
			}
		})
		if len(result.children) > 0 {
			p.taskResultRows(c, e, result.children, depth+1)
		}
	}
}

type taskResult struct {
	name, agent, task, output, status string
	children                          []taskResult
}

func taskColor(result taskResult) ui.Color {
	switch result.status {
	case "failed", "aborted":
		return colDanger
	default:
		return colSuccess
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
	if url := stringValue(e.toolInput, "url"); url != "" && (strings.HasPrefix(url, "https://") || strings.HasPrefix(url, "http://")) {
		button := ui.ButtonBase(c).Height(22).Padding(0, 6).Radius(5).AlignItems(ui.Center).
			Label(i18n.L("在浏览器打开"))
		button.Children(func() {
			ui.Text(c, i18n.L("在浏览器打开")).FontSize(10).TextColor(colPrime)
		})
		if button.Clicked() {
			p.mu.Lock()
			open := p.onOpenURL
			p.mu.Unlock()
			if open != nil {
				open(url)
			} else {
				_ = mygo.Shell.OpenExternal(url)
			}
		}
	}
	if output != "" {
		p.toolCode(c, e, output, 4)
	}
}
