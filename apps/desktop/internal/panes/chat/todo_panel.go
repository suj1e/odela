package chat

import (
	"fmt"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/shell"
)

func (p *Pane) todoButton(c *ui.Context) {
	p.mu.Lock()
	todos := append([]todoPhase(nil), p.todos...)
	p.mu.Unlock()
	if len(todos) == 0 {
		return
	}
	done, total := todoCounts(todos)
	label := fmt.Sprintf("%s %d/%d", i18n.L("待办"), done, total)
	button := menuRow(c, label)
	button.Children(func() {
		ui.Icon(c, shell.Glyph("list")).Size(10, 10).TextColor(colTertiary)
		ui.Text(c, label).FontSize(10.5).TextColor(colSecondary)
	})
	ui.Popover(c, button, &p.todoOpen, func() {
		ui.Column(c).Width(300).Padding(10).Gap(8).Radius(10).
			Background(colRaised).Border(1, colBorderStrong).Children(func() {
			ui.Row(c).FillWidth().AlignItems(ui.Center).Children(func() {
				ui.Text(c, i18n.L("待办")).FontSize(11).Bold().TextColor(colText).Grow(1)
				ui.Text(c, fmt.Sprintf("%d/%d", done, total)).FontSize(10).TextColor(colTertiary)
			})
			for _, phase := range todos {
				if phase.name != "" {
					ui.Text(c, phase.name).FontSize(10).Bold().TextColor(colSecondary)
				}
				for _, task := range phase.tasks {
					ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Start).Children(func() {
						ui.Box(c).Size(6, 6).Radius(999).Background(todoColor(task.status))
						ui.Text(c, task.content).FontSize(10.5).TextColor(colSecondary).FillWidth()
					})
				}
			}
		})
	})
}

func todoCounts(todos []todoPhase) (done, total int) {
	for _, phase := range todos {
		for _, task := range phase.tasks {
			total++
			if task.status == "completed" {
				done++
			}
		}
	}
	return done, total
}
