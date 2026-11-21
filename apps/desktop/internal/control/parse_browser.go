package control

import (
	"strconv"
	"strings"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func parseBrowser(argv []string) (Invocation, *Error) {
	inv := Invocation{Args: map[string]any{}}
	if len(argv) == 0 {
		return inv, NewError(protocol.ControlErrorInvalidArgument, "browser needs a subcommand: tabs, history, open, navigate, reload, back, forward, find, zoom, click, fill, type, press, snapshot, screenshot, eval or content")
	}

	switch argv[0] {
	case "tabs":
		return parseBrowserTabs(argv[1:])
	case "history":
		return parseBrowserHistory(argv[1:])
	case "open", "navigate":
		if argv[0] == "open" {
			inv.Command = protocol.CommandBrowserOpen
		} else {
			inv.Command = protocol.CommandBrowserNavigate
		}
		rest, jsonOut, err := stripJSON(argv[1:])
		if err != nil {
			return inv, err
		}
		inv.JSON = jsonOut
		if len(rest) != 1 {
			return inv, NewError(protocol.ControlErrorInvalidArgument, "browser %s needs exactly one URL", argv[0])
		}
		if strings.HasPrefix(rest[0], "-") {
			return inv, unknownToken(rest[0])
		}
		inv.Args["url"] = rest[0]
		return inv, checkArgs(inv)

	case "reload", "back", "forward":
		switch argv[0] {
		case "reload":
			inv.Command = protocol.CommandBrowserReload
		case "back":
			inv.Command = protocol.CommandBrowserBack
		default:
			inv.Command = protocol.CommandBrowserForward
		}
		rest, jsonOut, err := stripJSON(argv[1:])
		if err != nil {
			return inv, err
		}
		inv.JSON = jsonOut
		tabID, rest, err := takeStringFlag(rest, "--tab-id", "--tab")
		if err != nil {
			return inv, err
		}
		if err := expectNone(rest); err != nil {
			return inv, err
		}
		if tabID != "" {
			inv.Args["tabId"] = tabID
		}
		return inv, checkArgs(inv)

	case "find":
		inv.Command = protocol.CommandBrowserFind
		rest, jsonOut, err := stripJSON(argv[1:])
		if err != nil {
			return inv, err
		}
		inv.JSON = jsonOut
		forward := true
		hasDirection := false
		var positionals []string
		for _, token := range rest {
			switch token {
			case "--forward":
				if hasDirection {
					return inv, NewError(protocol.ControlErrorInvalidArgument, "browser find accepts only one of --forward or --backward")
				}
				hasDirection = true
				forward = true
			case "--backward":
				if hasDirection {
					return inv, NewError(protocol.ControlErrorInvalidArgument, "browser find accepts only one of --forward or --backward")
				}
				hasDirection = true
				forward = false
			default:
				if strings.HasPrefix(token, "-") {
					return inv, unknownToken(token)
				}
				positionals = append(positionals, token)
			}
		}
		if len(positionals) != 1 {
			return inv, NewError(protocol.ControlErrorInvalidArgument, "browser find needs exactly one text argument")
		}
		inv.Args["text"] = positionals[0]
		inv.Args["forward"] = forward
		return inv, checkArgs(inv)

	case "zoom":
		inv.Command = protocol.CommandBrowserZoom
		rest, jsonOut, err := stripJSON(argv[1:])
		if err != nil {
			return inv, err
		}
		inv.JSON = jsonOut
		if len(rest) != 1 {
			return inv, NewError(protocol.ControlErrorInvalidArgument, "browser zoom needs exactly one percent value")
		}
		percent, convErr := strconv.Atoi(rest[0])
		if convErr != nil {
			return inv, NewError(protocol.ControlErrorInvalidArgument, "browser zoom percent %q is not an integer", rest[0])
		}
		inv.Args["percent"] = percent
		return inv, checkArgs(inv)

	case "click":
		inv.Command = protocol.CommandBrowserClick
		return parseSingle(inv, argv[0], argv[1:], "selector")

	case "press":
		inv.Command = protocol.CommandBrowserPress
		return parseSingle(inv, argv[0], argv[1:], "key")

	case "fill", "type":
		if argv[0] == "fill" {
			inv.Command = protocol.CommandBrowserFill
		} else {
			inv.Command = protocol.CommandBrowserType
		}
		rest, jsonOut, err := stripJSON(argv[1:])
		if err != nil {
			return inv, err
		}
		inv.JSON = jsonOut
		if len(rest) != 2 {
			return inv, NewError(protocol.ControlErrorInvalidArgument, "browser %s needs a selector and text", argv[0])
		}
		inv.Args["selector"] = rest[0]
		inv.Args["text"] = rest[1]
		return inv, checkArgs(inv)

	case "eval":
		inv.Command = protocol.CommandBrowserEval
		return parseSingle(inv, argv[0], argv[1:], "script")

	case "snapshot":
		inv.Command = protocol.CommandBrowserSnapshot
		rest, jsonOut, err := stripJSON(argv[1:])
		if err != nil {
			return inv, err
		}
		inv.JSON = jsonOut
		if err := expectNone(rest); err != nil {
			return inv, err
		}
		return inv, checkArgs(inv)

	case "screenshot":
		inv.Command = protocol.CommandBrowserScreenshot
		rest, jsonOut, err := stripJSON(argv[1:])
		if err != nil {
			return inv, err
		}
		inv.JSON = jsonOut
		output, rest, err := takeStringFlag(rest, "--output", "-o")
		if err != nil {
			return inv, err
		}
		if output == "" && len(rest) == 1 {
			output = rest[0]
			rest = nil
		}
		if err := expectNone(rest); err != nil {
			return inv, err
		}
		if output != "" {
			inv.Args["output"] = output
		}
		return inv, checkArgs(inv)

	case "content":
		inv.Command = protocol.CommandBrowserContent
		rest, jsonOut, err := stripJSON(argv[1:])
		if err != nil {
			return inv, err
		}
		inv.JSON = jsonOut
		file, rest, err := takeStringFlag(rest, "--file")
		if err != nil {
			return inv, err
		}
		stdin := false
		var remaining []string
		for _, token := range rest {
			if token == "--stdin" {
				stdin = true
				continue
			}
			remaining = append(remaining, token)
		}
		if err := expectNone(remaining); err != nil {
			return inv, err
		}
		if file != "" {
			inv.Args["file"] = file
		}
		if stdin {
			inv.Args["stdin"] = true
		}
		return inv, checkArgs(inv)

	default:
		return inv, unknownToken("browser " + argv[0])
	}
}

func parseSingle(inv Invocation, name string, argv []string, arg string) (Invocation, *Error) {
	rest, jsonOut, err := stripJSON(argv)
	if err != nil {
		return inv, err
	}
	inv.JSON = jsonOut
	if len(rest) != 1 {
		return inv, NewError(protocol.ControlErrorInvalidArgument, "browser %s needs exactly one %s", name, arg)
	}
	inv.Args[arg] = rest[0]
	return inv, checkArgs(inv)
}
