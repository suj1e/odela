package control

import (
	"strconv"
	"strings"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

func parseBrowserTabs(argv []string) (Invocation, *Error) {
	inv := Invocation{Args: map[string]any{}}
	if len(argv) == 0 {
		return inv, NewError(protocol.ControlErrorInvalidArgument, "browser tabs needs a subcommand: list, new, close or select")
	}
	rest, jsonOut, err := stripJSON(argv[1:])
	if err != nil {
		return inv, err
	}
	inv.JSON = jsonOut

	switch argv[0] {
	case "list":
		inv.Command = protocol.CommandBrowserTabsList
		if err := expectNone(rest); err != nil {
			return inv, err
		}
	case "new":
		inv.Command = protocol.CommandBrowserTabsNew
		if len(rest) == 0 {
			return inv, checkArgs(inv)
		}
		if len(rest) > 1 || strings.HasPrefix(rest[0], "-") {
			return inv, unknownToken(rest[0])
		}
		inv.Args["url"] = rest[0]
	case "close", "select":
		if argv[0] == "close" {
			inv.Command = protocol.CommandBrowserTabsClose
		} else {
			inv.Command = protocol.CommandBrowserTabsSelect
		}
		if len(rest) != 1 || strings.HasPrefix(rest[0], "-") {
			return inv, NewError(protocol.ControlErrorInvalidArgument, "browser tabs %s needs exactly one tab id", argv[0])
		}
		inv.Args["tabId"] = rest[0]
	default:
		return inv, unknownToken("browser tabs " + argv[0])
	}
	return inv, checkArgs(inv)
}

func parseBrowserHistory(argv []string) (Invocation, *Error) {
	inv := Invocation{Args: map[string]any{}}
	if len(argv) == 0 {
		return inv, NewError(protocol.ControlErrorInvalidArgument, "browser history needs a subcommand: list or clear")
	}
	rest, jsonOut, err := stripJSON(argv[1:])
	if err != nil {
		return inv, err
	}
	inv.JSON = jsonOut

	switch argv[0] {
	case "clear":
		inv.Command = protocol.CommandBrowserHistoryClear
		if err := expectNone(rest); err != nil {
			return inv, err
		}
	case "list":
		inv.Command = protocol.CommandBrowserHistoryList
		limit, rest, err := takeStringFlag(rest, "--limit", "-n")
		if err != nil {
			return inv, err
		}
		if err := expectNone(rest); err != nil {
			return inv, err
		}
		if limit != "" {
			value, convErr := strconv.Atoi(limit)
			if convErr != nil {
				return inv, NewError(protocol.ControlErrorInvalidArgument, "browser history limit %q is not an integer", limit)
			}
			inv.Args["limit"] = value
		}
	default:
		return inv, unknownToken("browser history " + argv[0])
	}
	return inv, checkArgs(inv)
}
