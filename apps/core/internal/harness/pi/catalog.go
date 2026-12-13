package pi

import (
	"encoding/json"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

// wireCommand is one discoverable Pi command. Pi 1.10.0 returns name,
// description, source and sourceInfo; input hints, aliases and subcommands are
// decoded when an extension-style command supplies them.
type wireCommand struct {
	Name        string   `json:"name"`
	Description string   `json:"description"`
	Source      string   `json:"source"`
	Aliases     []string `json:"aliases"`
	Input       *struct {
		Hint string `json:"hint"`
	} `json:"input"`
	Subcommands []struct {
		Name        string `json:"name"`
		Description string `json:"description"`
		Usage       string `json:"usage"`
	} `json:"subcommands"`
}

type wireCommandsData struct {
	Commands []wireCommand `json:"commands"`
}

// emitCommands normalizes Pi's catalog and publishes commands.updated. Pi
// excludes its built-in TUI commands, so every item here is runnable through
// prompt as /name.
func (p *Process) emitCommands(raw json.RawMessage) {
	if len(raw) == 0 {
		return
	}
	var listed []wireCommand
	if json.Unmarshal(raw, &listed) != nil || listed == nil {
		var data wireCommandsData
		if json.Unmarshal(raw, &data) != nil {
			return
		}
		listed = data.Commands
	}
	commands := make([]protocol.SlashCommand, 0, len(listed))
	for _, command := range listed {
		name := strings.TrimPrefix(strings.TrimSpace(command.Name), "/")
		if name == "" {
			continue
		}
		item := protocol.SlashCommand{
			Name:   name,
			Source: strings.TrimSpace(command.Source),
		}
		if description := strings.TrimSpace(command.Description); description != "" {
			item.Description = &description
		}
		if command.Input != nil && command.Input.Hint != "" {
			hint := command.Input.Hint
			item.InputHint = &hint
		}
		if len(command.Aliases) > 0 {
			aliases := make([]string, 0, len(command.Aliases))
			for _, alias := range command.Aliases {
				if alias = strings.TrimPrefix(strings.TrimSpace(alias), "/"); alias != "" {
					aliases = append(aliases, alias)
				}
			}
			if len(aliases) > 0 {
				item.Aliases = &aliases
			}
		}
		if len(command.Subcommands) > 0 {
			subs := make([]struct {
				Description *string `json:"description,omitempty"`
				Name        string  `json:"name"`
				Usage       *string `json:"usage,omitempty"`
			}, 0, len(command.Subcommands))
			for _, sub := range command.Subcommands {
				subName := strings.TrimSpace(sub.Name)
				if subName == "" {
					continue
				}
				entry := struct {
					Description *string `json:"description,omitempty"`
					Name        string  `json:"name"`
					Usage       *string `json:"usage,omitempty"`
				}{Name: subName}
				if description := strings.TrimSpace(sub.Description); description != "" {
					entry.Description = &description
				}
				if usage := strings.TrimSpace(sub.Usage); usage != "" {
					entry.Usage = &usage
				}
				subs = append(subs, entry)
			}
			if len(subs) > 0 {
				item.Subcommands = &subs
			}
		}
		commands = append(commands, item)
	}
	p.emit(protocol.EventCommandsUpdated{
		ProtocolVersion: protocol.V1,
		SessionId:       p.sessionID,
		Commands:        commands,
		Type:            protocol.EventTypeCommandsUpdated,
	})
}
