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

// compactClient is the manual-compaction surface of the transport. CoreClient
// stays narrow; chat asserts this on the concrete client. A client without it
// still works through Send, so old transports keep the control.
type compactClient interface {
	SessionCompact(ctx context.Context, instructions string) error
}

func (p *Pane) compactSupported() bool {
	p.mu.Lock()
	capabilities := p.capabilities
	p.mu.Unlock()
	return capabilities == nil || capabilities.Compaction
}

// compactControl is the meta-row entry. The popover carries the optional
// custom instructions and the confirmation, so a single click never compacts
// a live session by accident.
func (p *Pane) compactControl(c *ui.Context) {
	if !p.compactSupported() {
		return
	}
	p.mu.Lock()
	busy, done, errText := p.compactBusy, p.compactDone, p.compactErr
	p.mu.Unlock()

	label := i18n.T("压缩", "Compact")
	b := ui.ButtonBase(c).Height(20).Padding(0, 7).Radius(5).
		Border(1, colBorderStrong).Background(colSubtle).
		AlignItems(ui.Center).Gap(4).Label(label)
	b.Children(func() {
		color := colPrime
		switch {
		case errText != "":
			color = colDanger
		case busy:
			color = colWarning
		case done:
			color = colSuccess
		}
		ui.Box(c).Size(5, 5).Radius(999).Background(color)
		ui.Text(c, label).FontSize(10.5).TextColor(colSecondary)
	})
	if busy {
		b.Disabled(true)
	}
	if b.Clicked() && !busy {
		p.mu.Lock()
		p.compactOpen = !p.compactOpen
		p.mu.Unlock()
		c.Invalidate()
	}
	p.compactPopover(c, b)

	if status := compactStatusLabel(busy, done, errText); status != "" {
		ui.Text(c, status).FontSize(9.5).TextColor(compactStatusColor(busy, done, errText))
	}
}

func compactStatusLabel(busy, done bool, errText string) string {
	switch {
	case busy:
		return i18n.T("压缩中…", "Compacting…")
	case errText != "":
		return i18n.T("压缩失败", "Compact failed")
	case done:
		return i18n.T("已压缩", "Compacted")
	default:
		return ""
	}
}

func compactStatusColor(busy, done bool, errText string) ui.Color {
	switch {
	case errText != "":
		return colDanger
	case busy:
		return colWarning
	case done:
		return colSuccess
	default:
		return colTertiary
	}
}

func (p *Pane) compactPopover(c *ui.Context, anchor ui.Element) {
	ui.PopoverBase(c, anchor, &p.compactOpen, func(panel ui.Element) {
		p.mu.Lock()
		busy, done, errText := p.compactBusy, p.compactDone, p.compactErr
		p.mu.Unlock()

		panel.Width(340).AttachTo(anchor, ui.AnchorTopStart, ui.AnchorBottomStart).
			Margin(0, 0, 6, 0).Padding(10).Gap(8).Radius(12).
			Background(colRaised).Border(1, colBorderStrong)
		panel.Children(func() {
			ui.Row(c).FillWidth().AlignItems(ui.Center).Gap(6).Children(func() {
				ui.Text(c, i18n.T("压缩上下文", "Compact context")).FontSize(11).Bold().
					TextColor(colText)
				ui.Spacer(c).Grow(1)
				if status := compactStatusLabel(busy, done, errText); status != "" {
					ui.Text(c, status).FontSize(9.5).
						TextColor(compactStatusColor(busy, done, errText))
				}
			})
			ui.Text(c, i18n.T("旧消息会被摘要，对话记录保留。",
				"Older messages are summarized; the conversation stays.")).
				FontSize(9.5).TextColor(colTertiary).FillWidth()
			ui.TextInput(c, &p.compactDraft).FillWidth().FontSize(11.5).
				Placeholder(i18n.T("自定义压缩说明（可选）", "Custom instructions (optional)")).
				Label(i18n.T("压缩说明", "Compact instructions"))
			run := ui.Button(c, i18n.T("开始压缩", "Compact now")).FontSize(10.5)
			run.Disabled(busy)
			if run.Clicked() && !busy {
				instructions := strings.TrimSpace(p.compactDraft)
				p.compactDraft = ""
				p.runCompact(instructions)
				c.Invalidate()
			}
			switch {
			case errText != "":
				ui.Text(c, i18n.T("压缩失败：", "Compaction failed: ")+errText).
					FontSize(10).TextColor(colDanger).FillWidth()
			case done:
				ui.Text(c, i18n.T("上下文已压缩。", "Context compacted.")).
					FontSize(10).TextColor(colSuccess).FillWidth()
			}
		})
	})
}

// runCompact sends one session.compact. It never sends a prompt, so
// compacting cannot add a transcript turn.
func (p *Pane) runCompact(instructions string) {
	instructions = strings.TrimSpace(instructions)
	p.mu.Lock()
	if p.compactBusy {
		p.mu.Unlock()
		return
	}
	core := p.client
	sessionID := p.sessionID
	p.compactBusy = true
	p.compactDone = false
	p.compactErr = ""
	if core == nil {
		p.compactBusy = false
		p.compactErr = i18n.T("core 未连接", "core is not connected")
		p.mu.Unlock()
		p.requestFrame()
		return
	}
	p.mu.Unlock()
	p.requestFrame()

	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
		defer cancel()
		var err error
		if compact, ok := core.(compactClient); ok {
			err = compact.SessionCompact(ctx, instructions)
		} else {
			err = p.sendCompact(ctx, core, sessionID, instructions)
		}
		p.mu.Lock()
		p.compactBusy = false
		if err != nil {
			p.compactErr = err.Error()
		} else {
			p.compactDone = true
		}
		p.mu.Unlock()
		p.requestFrame()
	}()
}

// sendCompact is the fallback for transports that predate SessionCompact. It
// still uses the generated command, not a prompt.
func (p *Pane) sendCompact(ctx context.Context, core client.CoreClient, sessionID, instructions string) error {
	p.mu.Lock()
	p.nextCommand++
	id := fmt.Sprintf("compact-%d", p.nextCommand)
	p.mu.Unlock()
	command := protocol.CommandSessionCompact{
		Id:              id,
		ProtocolVersion: protocol.V1,
		SessionId:       sessionID,
		Type:            protocol.CommandTypeSessionCompact,
	}
	if instructions != "" {
		command.CustomInstructions = &instructions
	}
	var cmd protocol.Command
	if err := cmd.FromCommandSessionCompact(command); err != nil {
		return fmt.Errorf("%s%w", i18n.T("压缩失败：", "compaction failed: "), err)
	}
	if err := core.Send(ctx, cmd); err != nil {
		return fmt.Errorf("%s%w", i18n.T("压缩失败：", "compaction failed: "), err)
	}
	return nil
}
