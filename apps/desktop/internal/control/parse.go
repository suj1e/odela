package control

import (
	"strings"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Invocation is a parsed command line. Skills and status are the two entry
// points that work without a running app.
type Invocation struct {
	Skills  bool
	Help    bool
	JSON    bool
	Command protocol.ControlCommandName
	Args    map[string]any
}

// ParseCLI parses the `odela` command line without touching the network. It
// validates command names, required arguments, pane names and URL schemes, so
// malformed input exits 3 even when the app is not running.
func ParseCLI(argv []string) (Invocation, *Error) {
	inv := Invocation{Args: map[string]any{}}
	if len(argv) == 0 {
		inv.Help = true
		return inv, nil
	}
	for _, arg := range argv {
		if arg == "-h" || arg == "--help" {
			inv.Help = true
			return inv, nil
		}
	}

	switch argv[0] {
	case "--skills":
		inv.Skills = true
		rest, jsonOut, err := stripJSON(argv[1:])
		if err != nil {
			return inv, err
		}
		if len(rest) != 0 {
			return inv, unknownToken(rest[0])
		}
		inv.JSON = jsonOut
		return inv, nil

	case "status":
		inv.Command = protocol.CommandStatus
		rest, jsonOut, err := stripJSON(argv[1:])
		if err != nil {
			return inv, err
		}
		if err := expectNone(rest); err != nil {
			return inv, err
		}
		inv.JSON = jsonOut
		return inv, checkArgs(inv)

	case "pane":
		return parsePane(argv[1:])

	case "browser":
		return parseBrowser(argv[1:])

	case "files":
		return parseFiles(argv[1:])

	default:
		return inv, unknownToken(argv[0])
	}
}

func parsePane(argv []string) (Invocation, *Error) {
	inv := Invocation{Args: map[string]any{}}
	if len(argv) == 0 {
		return inv, NewError(protocol.ControlErrorInvalidArgument, "pane needs a subcommand: list, open, close or focus")
	}
	rest, jsonOut, err := stripJSON(argv[1:])
	if err != nil {
		return inv, err
	}
	inv.JSON = jsonOut

	switch argv[0] {
	case "list":
		inv.Command = protocol.CommandPaneList
		if err := expectNone(rest); err != nil {
			return inv, err
		}
	case "open", "close", "focus":
		switch argv[0] {
		case "open":
			inv.Command = protocol.CommandPaneOpen
		case "close":
			inv.Command = protocol.CommandPaneClose
		default:
			inv.Command = protocol.CommandPaneFocus
		}
		if len(rest) != 1 {
			return inv, NewError(protocol.ControlErrorInvalidArgument, "pane %s needs exactly one pane name", argv[0])
		}
		if strings.HasPrefix(rest[0], "-") {
			return inv, unknownToken(rest[0])
		}
		inv.Args["name"] = rest[0]
	default:
		return inv, unknownToken("pane " + argv[0])
	}
	return inv, checkArgs(inv)
}

func parseFiles(argv []string) (Invocation, *Error) {
	inv := Invocation{Args: map[string]any{}}
	if len(argv) == 0 {
		return inv, NewError(protocol.ControlErrorInvalidArgument, "files needs a subcommand: reveal or open")
	}
	rest, jsonOut, err := stripJSON(argv[1:])
	if err != nil {
		return inv, err
	}
	inv.JSON = jsonOut

	switch argv[0] {
	case "reveal":
		inv.Command = protocol.CommandFilesReveal
	case "open":
		inv.Command = protocol.CommandFilesOpen
	default:
		return inv, unknownToken("files " + argv[0])
	}
	if len(rest) != 1 {
		return inv, NewError(protocol.ControlErrorInvalidArgument, "files %s needs exactly one path", argv[0])
	}
	if strings.HasPrefix(rest[0], "-") {
		return inv, unknownToken(rest[0])
	}
	inv.Args["path"] = rest[0]
	return inv, checkArgs(inv)
}

func checkArgs(inv Invocation) *Error {
	spec, ok := LookupCommand(inv.Command)
	if !ok {
		return NewError(protocol.ControlErrorInvalidArgument, "unknown command %q", inv.Command)
	}
	return ValidateArgs(spec, inv.Args)
}

// stripJSON removes --json wherever it appears and reports whether it was set.
func stripJSON(argv []string) ([]string, bool, *Error) {
	out := make([]string, 0, len(argv))
	jsonOut := false
	for _, token := range argv {
		if token == "--json" {
			jsonOut = true
			continue
		}
		out = append(out, token)
	}
	return out, jsonOut, nil
}

// takeStringFlag removes flag (and flag=value) from argv and returns its
// value. A missing value or a duplicate is an invalid argument.
func takeStringFlag(argv []string, names ...string) (string, []string, *Error) {
	out := make([]string, 0, len(argv))
	value := ""
	found := false
	for i := 0; i < len(argv); i++ {
		token := argv[i]
		matched := ""
		inline := false
		inlineValue := ""
		for _, name := range names {
			if token == name {
				matched = name
				break
			}
			if strings.HasPrefix(token, name+"=") {
				matched = name
				inline = true
				inlineValue = strings.TrimPrefix(token, name+"=")
				break
			}
		}
		if matched == "" {
			out = append(out, token)
			continue
		}
		if found {
			return "", nil, NewError(protocol.ControlErrorInvalidArgument, "flag %s given more than once", matched)
		}
		found = true
		if inline {
			value = inlineValue
			continue
		}
		if i+1 >= len(argv) {
			return "", nil, NewError(protocol.ControlErrorInvalidArgument, "flag %s needs a value", matched)
		}
		i++
		value = argv[i]
	}
	return value, out, nil
}

func expectNone(argv []string) *Error {
	if len(argv) == 0 {
		return nil
	}
	return unknownToken(argv[0])
}

func unknownToken(token string) *Error {
	if strings.HasPrefix(token, "-") {
		return NewError(protocol.ControlErrorInvalidArgument, "unknown flag %q", token)
	}
	return NewError(protocol.ControlErrorInvalidArgument, "unknown command %q", token)
}
