package chat

import (
	"strings"

	"github.com/egoist/mygo/ui"

	"github.com/suj1e/odela/apps/desktop/internal/i18n"
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

type slashItem struct {
	// command is the text inserted before the trailing space.
	command string
	// detail is the description shown at the end of the row.
	detail string
	// meta shows aliases and the input hint beside the command.
	meta string
	// sub marks a subcommand row so insertion can keep trailing arguments.
	sub bool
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
						if item.meta != "" {
							ui.Text(c, item.meta).Font("monospace").FontSize(9.5).
								TextColor(colTertiary).SingleLine()
						}
						ui.Text(c, item.detail).FontSize(10).TextColor(colTertiary).Grow(1).SingleLine()
					})
					if index == selected {
						b.Background(colSelected)
						selectedElement = b
					} else if b.Hovered() {
						b.Background(colHover)
					}
					if b.Clicked() {
						p.insertSlashItem(item)
						p.mu.Lock()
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
	dismissed, loaded, capabilities := p.slashDismissed, p.commandsLoaded, p.capabilities
	p.mu.Unlock()
	if dismissed || !strings.HasPrefix(strings.TrimLeft(prompt, " \t"), "/") {
		return nil
	}
	query := strings.TrimPrefix(strings.TrimLeft(prompt, " \t"), "/")
	if strings.ContainsAny(query, " \t") {
		return slashSubcommandItems(commands, query)
	}
	query = strings.ToLower(query)
	items := make([]slashItem, 0)
	if len(commands) > 0 || loaded {
		for _, command := range commands {
			if !slashCommandMatches(command, query) {
				continue
			}
			items = append(items, slashCommandItem(command))
			items = append(items, slashSubcommandRows(command, "")...)
		}
		return items
	}
	if capabilities != nil && !capabilities.Commands {
		return nil
	}
	for _, command := range slashCommands {
		if strings.HasPrefix(strings.ToLower(command.command), "/"+query) {
			items = append(items, slashItem{command: command.command, detail: command.detail})
		}
	}
	return items
}

// insertSlashItem completes a menu row. A subcommand keeps arguments the user
// already typed after the old subcommand prefix.
func (p *Pane) insertSlashItem(item slashItem) {
	text := item.command + " "
	if item.sub {
		p.mu.Lock()
		prompt := p.prompt
		p.mu.Unlock()
		if args := slashTrailingArgs(prompt); args != "" {
			text = item.command + " " + args
		}
	}
	p.setComposerText(text)
}

func slashTrailingArgs(prompt string) string {
	fields := strings.Fields(strings.TrimPrefix(strings.TrimLeft(prompt, " \t"), "/"))
	if len(fields) <= 2 {
		return ""
	}
	return strings.Join(fields[2:], " ")
}

func (p *Pane) completeSlashText() bool {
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
	p.insertSlashItem(items[index])
	p.mu.Lock()
	p.slashIndex = 0
	p.mu.Unlock()
	return true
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
