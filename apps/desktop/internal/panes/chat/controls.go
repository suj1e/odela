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
	p.attachPaths([]string{path})
}

// attachPaths appends files chosen by the picker or dropped on the composer.
func (p *Pane) attachPaths(paths []string) {
	p.mu.Lock()
	for _, path := range paths {
		if strings.TrimSpace(path) == "" {
			continue
		}
		if image, ok := loadPromptImage(path); ok {
			p.images = append(p.images, image)
			p.prompt = appendImageRef(p.prompt, len(p.images))
			continue
		}
		if strings.TrimSpace(p.prompt) == "" {
			p.prompt = path
		} else {
			p.prompt += " " + path
		}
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

type slashItem struct {
	command string
	detail  string
}

// slashMenu shows the agent-native command catalog, filtered by the text
// after the slash. Static commands remain a fallback for old harnesses.
func (p *Pane) slashMenu(c *ui.Context) {
	items := p.slashItems()
	if len(items) == 0 {
		return
	}
	p.mu.Lock()
	selected := p.slashIndex
	scroll := p.slashScroll
	p.slashScroll = false
	p.mu.Unlock()
	if selected < 0 || selected >= len(items) {
		selected = 0
	}
	var selectedElement ui.Element
	ui.Column(c).FillWidth().MaxHeight(330).Padding(7).Gap(2).Radius(10).
		Background(colRaised).Border(1, colBorderStrong).Children(func() {
		ui.Row(c).FillWidth().Padding(0, 6, 4, 6).Children(func() {
			ui.Text(c, i18n.L("命令")).FontSize(9.5).Bold().TextColor(colTertiary).Grow(1)
			ui.Text(c, "↑↓ · Tab / Enter · 滚轮").FontSize(9).TextColor(colTertiary)
		})
		ui.Scroll(c).FillWidth().MaxHeight(270).Children(func() {
			ui.Column(c).FillWidth().Gap(2).Children(func() {
				for index, item := range items {
					item := item
					index := index
					b := ui.ButtonBase(c).FillWidth().Height(30).Padding(0, 7).Radius(6).
						AlignItems(ui.Center).Gap(8).Label("Insert " + item.command)
					b.Children(func() {
						ui.Text(c, item.command).FontSize(11.5).TextColor(colText).SingleLine()
						ui.Text(c, item.detail).FontSize(10).TextColor(colTertiary).Grow(1).SingleLine()
					})
					if index == selected {
						b.Background(colSelected)
						selectedElement = b
					} else if b.Hovered() {
						b.Background(colHover)
					}
					if b.Clicked() {
						p.mu.Lock()
						p.prompt = item.command + " "
						p.slashIndex = 0
						p.mu.Unlock()
						c.Invalidate()
					}
				}
			})
		})
		if scroll {
			selectedElement.ScrollIntoView(ui.ScrollIntoViewOptions{Block: ui.ScrollCenter})
		}
	})
}

func (p *Pane) slashItems() []slashItem {
	p.mu.Lock()
	prompt, commands := p.prompt, append([]protocol.SlashCommand(nil), p.commands...)
	dismissed := p.slashDismissed
	p.mu.Unlock()
	if dismissed || !strings.HasPrefix(strings.TrimLeft(prompt, " \t"), "/") {
		return nil
	}
	query := strings.TrimPrefix(strings.TrimLeft(prompt, " \t"), "/")
	query = strings.ToLower(query)
	if strings.ContainsAny(query, " \t") {
		return nil
	}
	items := make([]slashItem, 0)
	if len(commands) > 0 {
		for _, command := range commands {
			name := "/" + strings.TrimPrefix(command.Name, "/")
			if !strings.HasPrefix(strings.ToLower(name), "/"+query) {
				continue
			}
			detail := command.Source
			if command.Description != nil && *command.Description != "" {
				detail = *command.Description
			}
			items = append(items, slashItem{command: name, detail: detail})
		}
		return items
	}
	for _, command := range slashCommands {
		if strings.HasPrefix(strings.ToLower(command.command), "/"+query) {
			items = append(items, slashItem{command: command.command, detail: command.detail})
		}
	}
	return items
}

func (p *Pane) completeSlash(k ui.TextKey) bool {
	items := p.slashItems()
	if len(items) == 0 {
		return false
	}
	p.mu.Lock()
	index := p.slashIndex
	p.mu.Unlock()
	if index < 0 || index >= len(items) {
		index = 0
	}
	k.SetText(items[index].command + " ")
	p.mu.Lock()
	p.slashIndex = 0
	p.mu.Unlock()
	return true
}

func (p *Pane) moveSlash(k ui.TextKey) bool {
	return p.moveSlashKey(k.Key)
}

func (p *Pane) moveSlashKey(key ui.Key) bool {
	items := p.slashItems()
	if len(items) == 0 {
		return false
	}
	p.mu.Lock()
	if key == ui.KeyDown {
		p.slashIndex = (p.slashIndex + 1) % len(items)
	} else {
		p.slashIndex = (p.slashIndex - 1 + len(items)) % len(items)
	}
	p.slashScroll = true
	p.mu.Unlock()
	p.requestFrame()
	return true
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
