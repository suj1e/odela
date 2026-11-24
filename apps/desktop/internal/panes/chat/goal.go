package chat

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/client"
	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// goalClient is the goal surface of the transport. CoreClient stays narrow;
// chat asserts this on the concrete client, as it does for btw and the model
// picker.
type goalClient interface {
	Goal(ctx context.Context, op protocol.CommandGoalOp, objective string) (client.GoalResult, error)
}

func (p *Pane) goalClient() (goalClient, bool) {
	p.mu.Lock()
	c := p.client
	p.mu.Unlock()
	if c == nil {
		return nil, false
	}
	gc, ok := c.(goalClient)
	return gc, ok
}

// goalSupported hides the control when a harness explicitly lacks goal mode.
func (p *Pane) goalSupported() bool {
	p.mu.Lock()
	capabilities := p.capabilities
	p.mu.Unlock()
	return capabilities == nil || capabilities.Goals
}

// runGoal is the one path for create, pause, resume and drop. It never sends a
// prompt, so a goal objective does not become a transcript turn.
func (p *Pane) runGoal(op protocol.CommandGoalOp, objective string) {
	gc, ok := p.goalClient()
	if !ok {
		p.mu.Lock()
		p.goalErr = i18n.T("当前 harness 不支持目标模式", "This harness does not support goals")
		p.mu.Unlock()
		p.requestFrame()
		return
	}
	p.mu.Lock()
	if p.goalBusy {
		p.mu.Unlock()
		return
	}
	p.goalBusy = true
	p.goalErr = ""
	p.mu.Unlock()
	p.requestFrame()
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		result, err := gc.Goal(ctx, op, objective)
		p.mu.Lock()
		p.goalBusy = false
		if err != nil {
			p.goalErr = err.Error()
		} else {
			p.applyGoalResultLocked(op, objective, result)
		}
		p.mu.Unlock()
		p.requestFrame()
	}()
}

// applyGoalResultLocked merges a command response. The response is the first
// truth; a later goal.updated event replaces it.
func (p *Pane) applyGoalResultLocked(op protocol.CommandGoalOp, objective string, result client.GoalResult) {
	goal := result.Goal
	if goal.Id == "" {
		goal = result.State.Goal
	}
	state := result.State
	if goal.Id != "" {
		state.Goal = goal
		p.goal = &goal
	}
	if state.Mode != "" || state.Enabled || goal.Id != "" {
		p.goalState = state
	}
	switch op {
	case protocol.GoalOpCreate:
		if goal.Id == "" {
			// Core accepted the command and will publish goal.updated; show
			// the objective as pending until the event carries the goal.
			now := time.Now()
			p.goal = &protocol.Goal{Objective: objective, CreatedAt: now, UpdatedAt: now}
		}
	case protocol.GoalOpPause:
		if p.goal != nil {
			p.goal.Status = protocol.GoalStatusPaused
		}
	case protocol.GoalOpResume:
		if p.goal != nil {
			p.goal.Status = protocol.GoalStatusActive
		}
	case protocol.GoalOpDrop:
		p.goal = nil
		p.goalState = protocol.GoalState{}
	}
}

// applyGoalUpdatedLocked handles goal.updated from a command or the agent's
// goal tool. Either the goal or the state may be the only field carried.
func (p *Pane) applyGoalUpdatedLocked(e protocol.EventGoalUpdated) {
	if e.Goal == nil && e.State == nil {
		return
	}
	var goal *protocol.Goal
	if e.Goal != nil && e.Goal.Id != "" {
		copied := *e.Goal
		goal = &copied
	}
	if e.State != nil {
		state := *e.State
		if state.Goal.Id != "" {
			copied := state.Goal
			state.Goal = copied
			goal = &copied
		}
		p.goalState = state
		if !state.Enabled && state.Goal.Id == "" {
			goal = nil
		}
	}
	if goal != nil && goal.Status == protocol.GoalStatusDropped {
		goal = nil
	}
	p.goal = goal
	p.goalErr = ""
	p.goalBusy = false
}

// goalControl sits in the composer meta row. The popover is compact on
// purpose: a full modal would crowd a control used while writing.
func (p *Pane) goalControl(c *ui.Context) {
	if !p.goalSupported() {
		return
	}
	p.mu.Lock()
	goal := cloneGoal(p.goal)
	state := p.goalState
	busy := p.goalBusy
	errText := p.goalErr
	open := p.goalOpen
	p.mu.Unlock()

	status := goalStatusLabel(goal, state, busy, errText)
	label := i18n.T("目标", "Goal")
	if status != "" {
		label += " · " + status
	}
	b := ui.ButtonBase(c).Height(20).Padding(0, 7).Radius(5).
		Border(1, colBorderStrong).Background(colSubtle).
		AlignItems(ui.Center).Gap(4).Label(label)
	if open {
		b.Border(1, colFocus)
	}
	b.Children(func() {
		color := colPrime
		if status != "" {
			color = goalStatusColor(goal, state, busy, errText)
		}
		ui.Box(c).Size(5, 5).Radius(999).Background(color)
		ui.Text(c, label).FontSize(10.5).TextColor(colSecondary).SingleLine()
	})
	if b.Clicked() {
		p.mu.Lock()
		p.goalOpen = !p.goalOpen
		p.mu.Unlock()
		c.Invalidate()
	}
	p.goalPopover(c, b)
}

func (p *Pane) goalPopover(c *ui.Context, anchor ui.Element) {
	ui.PopoverBase(c, anchor, &p.goalOpen, func(panel ui.Element) {
		p.mu.Lock()
		goal := cloneGoal(p.goal)
		state := p.goalState
		busy := p.goalBusy
		errText := p.goalErr
		p.mu.Unlock()

		panel.Width(340).AttachTo(anchor, ui.AnchorTopStart, ui.AnchorBottomStart).
			Margin(0, 0, 6, 0).Padding(10).Gap(8).Radius(12).
			Background(colRaised).Border(1, colBorderStrong)
		panel.Children(func() {
			ui.Row(c).FillWidth().AlignItems(ui.Center).Gap(6).Children(func() {
				ui.Text(c, i18n.T("目标", "Goal")).FontSize(11).Bold().
					TextColor(colText)
				if status := goalStatusLabel(goal, state, busy, errText); status != "" {
					btwStatusChipText(c, status, goalStatusColor(goal, state, busy, errText))
				}
				ui.Spacer(c).Grow(1)
				ui.Text(c, i18n.T("自主模式", "Autonomous mode")).FontSize(9.5).
					TextColor(colTertiary)
			})

			if goal != nil {
				objective := strings.TrimSpace(goal.Objective)
				if objective == "" {
					objective = i18n.T("等待目标描述…", "Waiting for an objective…")
				}
				ui.Text(c, objective).FontSize(11.5).TextColor(colSecondary).
					FillWidth()
				if usage := goalUsageLine(goal); usage != "" {
					ui.Text(c, usage).Font("monospace").FontSize(9.5).
						TextColor(colTertiary)
				}
				p.goalActions(c, goal, busy)
			}

			if errText != "" {
				ui.Text(c, i18n.T("目标操作失败：", "Goal failed: ")+errText).
					FontSize(10).TextColor(colDanger).FillWidth()
			}

			if goal == nil || goalFinished(goal) {
				ui.Box(c).FillWidth().Height(1).Background(colBorder)
				ui.TextInput(c, &p.goalDraft).FillWidth().FontSize(11.5).
					Placeholder(i18n.T("描述要实现的目标…", "Describe the goal…")).
					Label(i18n.T("目标描述", "Goal objective"))
				create := ui.Button(c, i18n.T("创建目标", "Create goal")).FontSize(10.5)
				create.Disabled(busy)
				if create.Clicked() && !busy {
					objective := strings.TrimSpace(p.goalDraft)
					if objective != "" {
						p.goalDraft = ""
						p.runGoal(protocol.GoalOpCreate, objective)
						c.Invalidate()
					}
				}
			}
		})
	})
}

func (p *Pane) goalActions(c *ui.Context, goal *protocol.Goal, busy bool) {
	ui.Row(c).FillWidth().Gap(6).AlignItems(ui.Center).Children(func() {
		switch goal.Status {
		case protocol.GoalStatusActive:
			pause := ui.Button(c, i18n.T("暂停目标", "Pause goal")).FontSize(10.5)
			pause.Disabled(busy)
			if pause.Clicked() && !busy {
				p.runGoal(protocol.GoalOpPause, "")
				c.Invalidate()
			}
		case protocol.GoalStatusPaused, protocol.GoalStatusBudgetLimited:
			resume := ui.Button(c, i18n.T("继续目标", "Resume goal")).FontSize(10.5)
			resume.Disabled(busy)
			if resume.Clicked() && !busy {
				p.runGoal(protocol.GoalOpResume, "")
				c.Invalidate()
			}
		}
		drop := ui.Button(c, i18n.T("放弃目标", "Drop goal")).FontSize(10.5)
		drop.Disabled(busy)
		if drop.Clicked() && !busy {
			p.runGoal(protocol.GoalOpDrop, "")
			c.Invalidate()
		}
	})
}

// goalCard is the compact status row above the composer. It stays one line
// plus an error line so the transcript and queue keep their space.
func (p *Pane) goalCard(c *ui.Context) {
	p.mu.Lock()
	goal := cloneGoal(p.goal)
	state := p.goalState
	busy := p.goalBusy
	errText := p.goalErr
	p.mu.Unlock()
	if goal == nil && !busy && errText == "" {
		return
	}
	status := goalStatusLabel(goal, state, busy, errText)
	color := goalStatusColor(goal, state, busy, errText)
	ui.Row(c).FillWidth().Justify(ui.Center).Children(func() {
		ui.Column(c).WidthPercent(100).MaxWidth(760).Children(func() {
			ui.Column(c).FillWidth().Gap(3).Children(func() {
				ui.Row(c).FillWidth().Padding(4, 8).Radius(8).
					Background(colSubtle).Border(1, colBorder).
					Gap(6).AlignItems(ui.Center).Children(func() {
					ui.Box(c).Size(5, 5).Radius(999).Background(color)
					ui.Text(c, i18n.T("当前目标", "Current goal")).FontSize(9.5).
						TextColor(colTertiary)
					objective := ""
					if goal != nil {
						objective = strings.TrimSpace(goal.Objective)
					}
					if objective == "" {
						objective = i18n.T("等待目标描述…", "Waiting for an objective…")
					}
					ui.Text(c, objective).FontSize(10.5).TextColor(colSecondary).
						Grow(1).SingleLine().Ellipsis("…")
					if goal != nil {
						if usage := goalUsageLine(goal); usage != "" {
							ui.Text(c, usage).Font("monospace").FontSize(9).
								TextColor(colTertiary)
						}
					}
					ui.Text(c, status).FontSize(9.5).TextColor(color)
				})
				if errText != "" {
					ui.Text(c, i18n.T("目标出错：", "Goal error: ")+errText).
						FontSize(10).TextColor(colDanger).FillWidth()
				}
			})
		})
	})
}

func cloneGoal(goal *protocol.Goal) *protocol.Goal {
	if goal == nil {
		return nil
	}
	copy := *goal
	return &copy
}

func goalFinished(goal *protocol.Goal) bool {
	if goal == nil {
		return false
	}
	return goal.Status == protocol.GoalStatusComplete ||
		goal.Status == protocol.GoalStatusDropped ||
		goal.Status == protocol.GoalStatusBudgetLimited
}

// goalStatusLabel prefers the protocol status and falls back to local
// pending/error states so every phase is visible in the row and the control.
func goalStatusLabel(goal *protocol.Goal, state protocol.GoalState, busy bool, errText string) string {
	if busy {
		return i18n.T("提交中…", "Working…")
	}
	if goal == nil {
		if errText != "" {
			return i18n.T("出错", "Error")
		}
		return ""
	}
	if state.Mode == protocol.GoalModeExiting && state.Reason != nil &&
		*state.Reason == protocol.GoalModeReasonCompleted {
		return i18n.T("已完成", "Complete")
	}
	switch goal.Status {
	case protocol.GoalStatusActive:
		return i18n.T("进行中", "Active")
	case protocol.GoalStatusPaused:
		return i18n.T("已暂停", "Paused")
	case protocol.GoalStatusBudgetLimited:
		return i18n.T("预算耗尽", "Budget limited")
	case protocol.GoalStatusComplete:
		return i18n.T("已完成", "Complete")
	case protocol.GoalStatusDropped:
		return i18n.T("已放弃", "Dropped")
	default:
		if errText != "" {
			return i18n.T("出错", "Error")
		}
		return i18n.T("启动中…", "Starting…")
	}
}

func goalStatusColor(goal *protocol.Goal, state protocol.GoalState, busy bool, errText string) ui.Color {
	if errText != "" {
		return colDanger
	}
	if busy {
		return colWarning
	}
	if goal == nil {
		return colTertiary
	}
	if state.Mode == protocol.GoalModeExiting && state.Reason != nil &&
		*state.Reason == protocol.GoalModeReasonCompleted {
		return colSuccess
	}
	switch goal.Status {
	case protocol.GoalStatusActive:
		return colWarning
	case protocol.GoalStatusComplete:
		return colSuccess
	case protocol.GoalStatusPaused:
		return colTertiary
	case protocol.GoalStatusBudgetLimited:
		return colDanger
	case protocol.GoalStatusDropped:
		return colTertiary
	default:
		return colWarning
	}
}

func goalUsageLine(goal *protocol.Goal) string {
	if goal == nil {
		return ""
	}
	parts := make([]string, 0, 2)
	if goal.TokenBudget != nil {
		parts = append(parts, fmt.Sprintf("%s / %s tok",
			compactCount(goal.TokensUsed), compactCount(*goal.TokenBudget)))
	} else if goal.TokensUsed > 0 {
		parts = append(parts, fmt.Sprintf("%s tok", compactCount(goal.TokensUsed)))
	}
	if goal.TimeUsedSeconds > 0 {
		parts = append(parts, goalTimeLabel(goal.TimeUsedSeconds))
	}
	return strings.Join(parts, " · ")
}

func goalTimeLabel(seconds float32) string {
	duration := time.Duration(seconds * float32(time.Second))
	if duration < time.Minute {
		return fmt.Sprintf("%.0fs", seconds)
	}
	if duration < time.Hour {
		return fmt.Sprintf("%dm", int(duration.Minutes()))
	}
	return fmt.Sprintf("%dh%02dm", int(duration.Hours()), int(duration.Minutes())%60)
}
