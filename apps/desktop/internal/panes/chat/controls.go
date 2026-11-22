package chat

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

var slashCommands = []struct {
	command string
	detail  string
}{
	{"/compact", i18n.L("压缩上下文")},
	{"/resume", i18n.L("恢复会话")},
	{"/model", i18n.L("切换模型")},
	{"/skills", i18n.L("运行技能")},
}

var thinkingLevels = []string{"low", "medium", "high"}

// SetFilePicker replaces the native attach dialog, for tests.
func (p *Pane) SetFilePicker(fn func() (string, error)) {
	p.mu.Lock()
	p.chooseFile = fn
	p.mu.Unlock()
}

func (p *Pane) attachFile() {
	p.mu.Lock()
	picker := p.chooseFile
	p.mu.Unlock()
	if picker == nil {
		picker = defaultChooseFile
	}
	path, err := picker()
	if err != nil || path == "" {
		return
	}
	p.mu.Lock()
	if strings.TrimSpace(p.prompt) == "" {
		p.prompt = path
	} else {
		p.prompt += " " + path
	}
	p.mu.Unlock()
	p.requestFrame()
}

func defaultChooseFile() (string, error) {
	paths, err := mygo.Dialog.Open(mygo.OpenDialogOptions{Title: "Attach file"})
	if err != nil {
		return "", err
	}
	if len(paths) == 0 {
		return "", nil
	}
	return paths[0], nil
}

// cycleThinking sends the next Low/Medium/Max level for the current session.
func (p *Pane) cycleThinking(current string) {
	next := nextThinkingLevel(current)
	p.mu.Lock()
	p.nextCommand++
	id := fmt.Sprintf("thinking-%d", p.nextCommand)
	sessionID := p.sessionID
	client := p.client
	p.mu.Unlock()

	command := protocol.CommandThinkingSet{
		Id:              id,
		Level:           protocol.CommandThinkingSetLevel(next),
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeThinkingSet,
	}
	var cmd protocol.Command
	err := cmd.FromCommandThinkingSet(command)
	if err == nil && client != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		err = client.Send(ctx, cmd)
		cancel()
	} else if client == nil {
		err = fmt.Errorf("%s", i18n.L("core 未连接"))
	}
	if err != nil {
		p.mu.Lock()
		p.addEntry(entry{kind: entryError, text: fmt.Sprintf("%s%v", i18n.L("设置思考等级失败："), err), at: time.Now()})
		p.mu.Unlock()
	} else {
		p.mu.Lock()
		p.meta.Thinking = next
		p.mu.Unlock()
	}
	p.requestFrame()
}

func nextThinkingLevel(current string) string {
	current = strings.ToLower(strings.TrimSpace(current))
	for i, level := range thinkingLevels {
		switch current {
		case "max", "high":
			if level == "high" {
				return thinkingLevels[(i+1)%len(thinkingLevels)]
			}
		default:
			if level == current {
				return thinkingLevels[(i+1)%len(thinkingLevels)]
			}
		}
	}
	return "low"
}

func thinkingLabel(level string) string {
	switch strings.ToLower(strings.TrimSpace(level)) {
	case "low":
		return "Low"
	case "medium":
		return "Medium"
	case "high", "max":
		return "Max"
	default:
		return "—"
	}
}

// setModel sends the model id typed in the popover. There is no fake catalog:
// the field is the whole source of the id.
func (p *Pane) setModel(model string) {
	model = strings.TrimSpace(model)
	if model == "" {
		return
	}
	p.mu.Lock()
	p.nextCommand++
	id := fmt.Sprintf("model-%d", p.nextCommand)
	sessionID := p.sessionID
	client := p.client
	p.mu.Unlock()
	command := protocol.CommandModelSet{
		Id:              id,
		Model:           model,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeModelSet,
	}
	var cmd protocol.Command
	err := cmd.FromCommandModelSet(command)
	if err == nil && client != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		err = client.Send(ctx, cmd)
		cancel()
	} else if client == nil {
		err = fmt.Errorf("%s", i18n.L("core 未连接"))
	}
	if err != nil {
		p.mu.Lock()
		p.addEntry(entry{kind: entryError, text: fmt.Sprintf("%s%v", i18n.L("设置模型失败："), err), at: time.Now()})
		p.mu.Unlock()
	} else {
		p.mu.Lock()
		p.meta.Model = model
		p.mu.Unlock()
	}
	p.requestFrame()
}

// setApproval changes the harness approval policy at runtime. OMP restarts
// its process against the same native session so the new mode takes effect.
func (p *Pane) setApproval(mode string) {
	p.mu.Lock()
	p.nextCommand++
	id := fmt.Sprintf("approval-%d", p.nextCommand)
	sessionID := p.sessionID
	client := p.client
	p.mu.Unlock()
	if mode == "" || client == nil {
		return
	}
	command := protocol.CommandSessionApproval{
		Id: id, Mode: mode, ProtocolVersion: protocol.V1,
		SessionId: sessionID, Type: protocol.CommandTypeSessionApproval,
	}
	var cmd protocol.Command
	err := cmd.FromCommandSessionApproval(command)
	if err == nil {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		err = client.Send(ctx, cmd)
		cancel()
	}
	if err != nil {
		p.mu.Lock()
		p.addEntry(entry{kind: entryError, text: fmt.Sprintf("%s%v", i18n.L("设置权限失败："), err), at: time.Now()})
		p.mu.Unlock()
		p.requestFrame()
		return
	}
	p.mu.Lock()
	p.meta.ApprovalMode = mode
	p.mu.Unlock()
	p.notifyApproval(mode)
	p.requestFrame()
}

func contextLabel(tokens, window int, percent float32) string {
	if window <= 0 {
		return "—"
	}
	return fmt.Sprintf("%s / %s · %.0f%%", compactCount(tokens), compactCount(window), percent)
}

func compactCount(n int) string {
	if n >= 1000 {
		return fmt.Sprintf("%.1fk", float64(n)/1000)
	}
	return fmt.Sprintf("%d", n)
}

// slashMenu inserts a command into the draft when it starts with a slash.
func (p *Pane) slashMenu(c *ui.Context) {
	ui.Column(c).FillWidth().Padding(6).Gap(2).Radius(10).
		Background(colRaised).Border(1, colBorderStrong).Children(func() {
		for _, item := range slashCommands {
			item := item
			b := ui.ButtonBase(c).FillWidth().Height(28).Padding(0, 8).Radius(6).
				AlignItems(ui.Center).Gap(8).Label("Insert " + item.command)
			b.Children(func() {
				ui.Text(c, item.command).FontSize(11.5).TextColor(colText)
				ui.Text(c, item.detail).FontSize(10).TextColor(colTertiary).Grow(1)
			})
			if b.Hovered() {
				b.Background(colHover)
			}
			if b.Clicked() {
				p.mu.Lock()
				p.prompt = item.command + " "
				p.mu.Unlock()
				c.Invalidate()
			}
		}
	})
}

// modelPopover edits the real model id and sends CommandModelSet.
func (p *Pane) modelPopover(c *ui.Context, anchor ui.Element, model string) {
	ui.Popover(c, anchor, &p.modelOpen, func() {
		ui.Column(c).Width(260).Padding(10).Gap(8).Radius(10).
			Background(colRaised).Border(1, colBorderStrong).Children(func() {
			ui.Text(c, "Model").FontSize(11).Bold().TextColor(colText)
			ui.Text(c, model).FontSize(10.5).TextColor(colTertiary)
			ui.TextInput(c, &p.modelDraft).FillWidth().FontSize(11.5)
			ui.Row(c).FillWidth().Justify(ui.End).Children(func() {
				if ui.Button(c, i18n.L("设置")).FontSize(10.5).Clicked() {
					p.setModel(p.modelDraft)
					p.modelOpen = false
					c.Invalidate()
				}
			})
		})
	})
}
