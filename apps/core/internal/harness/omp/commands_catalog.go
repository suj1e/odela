package omp

import (
	"encoding/json"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/protocol"
)

type wireCommand struct {
	Name        string   `json:"name"`
	Source      string   `json:"source"`
	Aliases     []string `json:"aliases"`
	Description string   `json:"description"`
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

func (p *Process) emitCommands(raw json.RawMessage) {
	if len(raw) == 0 {
		return
	}
	var wireCommands []wireCommand
	if json.Unmarshal(raw, &wireCommands) != nil || wireCommands == nil {
		var data wireCommandsData
		if json.Unmarshal(raw, &data) != nil {
			return
		}
		wireCommands = data.Commands
	}
	commands := make([]protocol.SlashCommand, 0, len(wireCommands))
	for _, command := range wireCommands {
		name := strings.TrimPrefix(strings.TrimSpace(command.Name), "/")
		if name == "" {
			continue
		}
		item := protocol.SlashCommand{Name: name, Source: command.Source}
		if command.Description != "" {
			item.Description = &command.Description
		}
		if command.Input != nil && command.Input.Hint != "" {
			item.InputHint = &command.Input.Hint
		}
		if len(command.Aliases) > 0 {
			aliases := append([]string(nil), command.Aliases...)
			item.Aliases = &aliases
		}
		if len(command.Subcommands) > 0 {
			subs := make([]struct {
				Description *string `json:"description,omitempty"`
				Name        string  `json:"name"`
				Usage       *string `json:"usage,omitempty"`
			}, 0, len(command.Subcommands))
			for _, sub := range command.Subcommands {
				entry := struct {
					Description *string `json:"description,omitempty"`
					Name        string  `json:"name"`
					Usage       *string `json:"usage,omitempty"`
				}{Name: sub.Name}
				if sub.Description != "" {
					entry.Description = &sub.Description
				}
				if sub.Usage != "" {
					entry.Usage = &sub.Usage
				}
				subs = append(subs, entry)
			}
			item.Subcommands = &subs
		}
		commands = append(commands, item)
	}
	p.emit(protocol.EventCommandsUpdated{
		ProtocolVersion: protocol.V1, SessionId: p.sessionID,
		Commands: commands, Type: protocol.EventTypeCommandsUpdated,
	})
}
