package chat

import (
	"strings"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func slashName(name string) string {
	return "/" + strings.TrimPrefix(strings.TrimSpace(name), "/")
}

func slashAliases(command protocol.SlashCommand) []string {
	if command.Aliases == nil {
		return nil
	}
	aliases := make([]string, 0, len(*command.Aliases))
	for _, alias := range *command.Aliases {
		alias = strings.TrimSpace(alias)
		if alias == "" {
			continue
		}
		aliases = append(aliases, slashName(alias))
	}
	return aliases
}

func slashCommandMatches(command protocol.SlashCommand, query string) bool {
	if strings.HasPrefix(strings.ToLower(strings.TrimPrefix(slashName(command.Name), "/")), query) {
		return true
	}
	for _, alias := range slashAliases(command) {
		if strings.HasPrefix(strings.ToLower(strings.TrimPrefix(alias, "/")), query) {
			return true
		}
	}
	return false
}

func slashCommandItem(command protocol.SlashCommand) slashItem {
	detail := command.Source
	if command.Description != nil && strings.TrimSpace(*command.Description) != "" {
		detail = strings.TrimSpace(*command.Description)
	}
	var meta []string
	meta = append(meta, slashAliases(command)...)
	if command.InputHint != nil && strings.TrimSpace(*command.InputHint) != "" {
		meta = append(meta, "<"+strings.TrimSpace(*command.InputHint)+">")
	}
	return slashItem{
		command: slashName(command.Name),
		detail:  detail,
		meta:    strings.Join(meta, " "),
	}
}

// slashSubcommandRows lists one command's subcommands, optionally filtered by
// the text the user has typed after the parent's space.
func slashSubcommandRows(command protocol.SlashCommand, prefix string) []slashItem {
	if command.Subcommands == nil {
		return nil
	}
	name := slashName(command.Name)
	prefix = strings.ToLower(prefix)
	items := make([]slashItem, 0, len(*command.Subcommands))
	for _, sub := range *command.Subcommands {
		if prefix != "" && !strings.HasPrefix(strings.ToLower(sub.Name), prefix) {
			continue
		}
		detail := ""
		if sub.Description != nil {
			detail = strings.TrimSpace(*sub.Description)
		}
		meta := ""
		if sub.Usage != nil && strings.TrimSpace(*sub.Usage) != "" {
			if detail == "" {
				detail = strings.TrimSpace(*sub.Usage)
			} else {
				meta = strings.TrimSpace(*sub.Usage)
			}
		}
		items = append(items, slashItem{
			command: name + " " + sub.Name,
			detail:  detail,
			meta:    meta,
			sub:     true,
		})
	}
	return items
}

// slashSubcommandItems matches "/parent sub-prefix [args]" against the parent
// command's subcommands. A bare parent or an already complete subcommand
// closes the menu so Enter sends the prompt instead of completing it.
func slashSubcommandItems(commands []protocol.SlashCommand, query string) []slashItem {
	fields := strings.Fields(query)
	if len(fields) < 2 {
		return nil
	}
	for _, command := range commands {
		if !slashTokenMatches(command, fields[0]) {
			continue
		}
		tail := fields[1]
		if slashCompleteSubcommand(command, tail) {
			return nil
		}
		return slashSubcommandRows(command, tail)
	}
	return nil
}

func slashTokenMatches(command protocol.SlashCommand, token string) bool {
	canonical := strings.TrimPrefix(slashName(command.Name), "/")
	if strings.EqualFold(canonical, token) {
		return true
	}
	for _, alias := range slashAliases(command) {
		if strings.EqualFold(strings.TrimPrefix(alias, "/"), token) {
			return true
		}
	}
	return false
}

func slashCompleteSubcommand(command protocol.SlashCommand, token string) bool {
	if command.Subcommands == nil {
		return false
	}
	for _, sub := range *command.Subcommands {
		if strings.EqualFold(sub.Name, token) {
			return true
		}
	}
	return false
}
