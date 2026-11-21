package control

import (
	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// Version is the appVersion advertised by `odela --skills`. The installer may
// override it at build time through CLIOptions.Version.
const Version = "0.1.0"

// Arg is one command argument. It mirrors contracts/control SkillsArg.
type Arg struct {
	Name        string
	Type        protocol.SkillsArgType
	Required    bool
	Description string
}

// CommandSpec is one command in the frozen control contract. The same table
// drives CLI parsing, server-side validation and the --skills manifest, so a
// new command only needs one entry.
type CommandSpec struct {
	Name       protocol.ControlCommandName
	Summary    string
	Category   protocol.SkillsCommandCategory
	Permission protocol.SkillsCommandPermission
	Args       []Arg
}

// Commands returns every control command in contract order.
func Commands() []CommandSpec {
	out := make([]CommandSpec, len(commandSpecs))
	copy(out, commandSpecs)
	return out
}

// LookupCommand finds a command spec by name.
func LookupCommand(name protocol.ControlCommandName) (CommandSpec, bool) {
	spec, ok := commandByName[name]
	return spec, ok
}

var commandSpecs = []CommandSpec{
	{
		Name:       protocol.CommandStatus,
		Summary:    "Show app, pane and session status.",
		Category:   protocol.SkillsCategoryStatus,
		Permission: protocol.SkillsPermissionRead,
	},
	{
		Name:       protocol.CommandPaneList,
		Summary:    "List shell panes.",
		Category:   protocol.SkillsCategoryPane,
		Permission: protocol.SkillsPermissionRead,
	},
	{
		Name:       protocol.CommandPaneOpen,
		Summary:    "Open or focus a pane.",
		Category:   protocol.SkillsCategoryPane,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{paneNameArg()},
	},
	{
		Name:       protocol.CommandPaneClose,
		Summary:    "Close a pane.",
		Category:   protocol.SkillsCategoryPane,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{paneNameArg()},
	},
	{
		Name:       protocol.CommandPaneFocus,
		Summary:    "Focus a pane.",
		Category:   protocol.SkillsCategoryPane,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{paneNameArg()},
	},
	{
		Name:       protocol.CommandBrowserTabsList,
		Summary:    "List browser tabs.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionRead,
	},
	{
		Name:       protocol.CommandBrowserTabsNew,
		Summary:    "Open a browser tab.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{{Name: "url", Type: protocol.SkillsArgTypeString, Description: "URL to load (http or https)."}},
	},
	{
		Name:       protocol.CommandBrowserTabsClose,
		Summary:    "Close a browser tab.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{tabIDArg()},
	},
	{
		Name:       protocol.CommandBrowserTabsSelect,
		Summary:    "Select a browser tab.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{tabIDArg()},
	},
	{
		Name:       protocol.CommandBrowserHistoryList,
		Summary:    "List browser history.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionRead,
		Args:       []Arg{{Name: "limit", Type: protocol.SkillsArgTypeInteger, Description: "Maximum entries to return."}},
	},
	{
		Name:       protocol.CommandBrowserHistoryClear,
		Summary:    "Clear browser history.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
	},
	{
		Name:       protocol.CommandBrowserOpen,
		Summary:    "Open a URL in a new browser tab.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{urlArg()},
	},
	{
		Name:       protocol.CommandBrowserNavigate,
		Summary:    "Navigate the active tab to a URL.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{urlArg()},
	},
	{
		Name:       protocol.CommandBrowserReload,
		Summary:    "Reload a browser tab.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{optionalTabIDArg()},
	},
	{
		Name:       protocol.CommandBrowserBack,
		Summary:    "Go back in a browser tab.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{optionalTabIDArg()},
	},
	{
		Name:       protocol.CommandBrowserForward,
		Summary:    "Go forward in a browser tab.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{optionalTabIDArg()},
	},
	{
		Name:       protocol.CommandBrowserFind,
		Summary:    "Find text in the page.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args: []Arg{
			{Name: "text", Type: protocol.SkillsArgTypeString, Required: true, Description: "Text to find."},
			{Name: "forward", Type: protocol.SkillsArgTypeBoolean, Description: "Search forward; defaults to true."},
		},
	},
	{
		Name:       protocol.CommandBrowserZoom,
		Summary:    "Set page zoom.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{{Name: "percent", Type: protocol.SkillsArgTypeInteger, Required: true, Description: "Zoom percentage; 100 is the default."}},
	},
	{
		Name:       protocol.CommandBrowserClick,
		Summary:    "Click a page element by DOM selector.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{selectorArg},
	},
	{
		Name:       protocol.CommandBrowserFill,
		Summary:    "Replace the content of a page field.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{selectorArg, textArg},
	},
	{
		Name:       protocol.CommandBrowserType,
		Summary:    "Type text into a page field without replacing it.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{selectorArg, textArg},
	},
	{
		Name:       protocol.CommandBrowserPress,
		Summary:    "Send a key press to the page.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{{Name: "key", Type: protocol.SkillsArgTypeString, Required: true, Description: "Key name or character."}},
	},
	{
		Name:       protocol.CommandBrowserSnapshot,
		Summary:    "Read page structure and interactive elements.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionRead,
	},
	{
		Name:       protocol.CommandBrowserScreenshot,
		Summary:    "Capture the page to a PNG file.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionRead,
		Args:       []Arg{{Name: "output", Type: protocol.SkillsArgTypePath, Description: "Destination path; the server picks one when omitted."}},
	},
	{
		Name:       protocol.CommandBrowserEval,
		Summary:    "Evaluate a script in the page context; application bindings are unreachable.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{{Name: "script", Type: protocol.SkillsArgTypeString, Required: true, Description: "JavaScript source."}},
	},
	{
		Name:       protocol.CommandBrowserContent,
		Summary:    "Load local HTML as untrusted page content.",
		Category:   protocol.SkillsCategoryBrowser,
		Permission: protocol.SkillsPermissionControl,
		Args: []Arg{
			{Name: "file", Type: protocol.SkillsArgTypePath, Description: "HTML file to load; use instead of stdin."},
			{Name: "stdin", Type: protocol.SkillsArgTypeBoolean, Description: "Read HTML from standard input."},
		},
	},
	{
		Name:       protocol.CommandFilesReveal,
		Summary:    "Reveal a path in the files pane.",
		Category:   protocol.SkillsCategoryFiles,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{{Name: "path", Type: protocol.SkillsArgTypePath, Required: true, Description: "Path to reveal."}},
	},
	{
		Name:       protocol.CommandFilesOpen,
		Summary:    "Open a file preview in the files pane.",
		Category:   protocol.SkillsCategoryFiles,
		Permission: protocol.SkillsPermissionControl,
		Args:       []Arg{{Name: "path", Type: protocol.SkillsArgTypePath, Required: true, Description: "Path to open."}},
	},
}

var commandByName = func() map[protocol.ControlCommandName]CommandSpec {
	m := make(map[protocol.ControlCommandName]CommandSpec, len(commandSpecs))
	for _, spec := range commandSpecs {
		m[spec.Name] = spec
	}
	return m
}()

var (
	selectorArg = Arg{Name: "selector", Type: protocol.SkillsArgTypeString, Required: true, Description: "DOM selector or accessibility reference; never a coordinate."}
	textArg     = Arg{Name: "text", Type: protocol.SkillsArgTypeString, Required: true, Description: "Text to enter."}
	urlArgValue = Arg{Name: "url", Type: protocol.SkillsArgTypeString, Required: true, Description: "Absolute http or https URL."}
)

func paneNameArg() Arg {
	return Arg{Name: "name", Type: protocol.SkillsArgTypeString, Required: true, Description: "Pane name: chat, browser, files or terminal."}
}

func tabIDArg() Arg {
	return Arg{Name: "tabId", Type: protocol.SkillsArgTypeString, Required: true, Description: "Browser tab id."}
}

func optionalTabIDArg() Arg {
	arg := tabIDArg()
	arg.Required = false
	arg.Description = "Browser tab id; defaults to the active tab."
	return arg
}

func urlArg() Arg { return urlArgValue }
