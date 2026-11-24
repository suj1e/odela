package chat

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/egoist/mygo"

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

func thinkingLabel(level string) string {
	switch strings.ToLower(strings.TrimSpace(level)) {
	case "off":
		return "Off"
	case "minimal":
		return "Minimal"
	case "low":
		return "Low"
	case "medium":
		return "Medium"
	case "high":
		return "High"
	case "xhigh":
		return "XHigh"
	case "max":
		return "Max"
	case "auto":
		return "Auto"
	default:
		return "—"
	}
}

// setModel sends the model chosen from the harness picker or typed in the
// manual fallback.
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

// setThinking sends the chosen reasoning effort and keeps the composer's
// model control in step with it.
func (p *Pane) setThinking(level string) {
	level = strings.ToLower(strings.TrimSpace(level))
	if level == "" {
		return
	}
	p.mu.Lock()
	p.nextCommand++
	id := fmt.Sprintf("thinking-%d", p.nextCommand)
	sessionID := p.sessionID
	client := p.client
	p.mu.Unlock()
	command := protocol.CommandThinkingSet{
		Id: id, Level: protocol.CommandThinkingSetLevel(level),
		ProtocolVersion: protocol.V1, SessionId: sessionID,
		Type: protocol.CommandTypeThinkingSet,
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
		p.requestFrame()
		return
	}
	p.mu.Lock()
	p.meta.Thinking = level
	p.modelLevel = level
	p.modelAuto = level == "auto"
	if level != "auto" {
		p.modelThinkingIndex = float64(indexOfLevel(p.modelThinking, level))
	}
	p.mu.Unlock()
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
