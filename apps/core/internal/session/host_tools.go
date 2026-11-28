package session

import "github.com/suj1e/odela/apps/core/internal/harness"

// hostToolDefinitions is the stable tool surface odela exposes to harnesses.
// The desktop host executes the calls; core only forwards them.
func hostToolDefinitions() []harness.HostToolDefinition {
	object := func(props map[string]interface{}, required ...string) map[string]interface{} {
		return map[string]interface{}{
			"type":                 "object",
			"properties":           props,
			"required":             required,
			"additionalProperties": false,
		}
	}
	text := func(description string) map[string]interface{} {
		return map[string]interface{}{"type": "string", "description": description}
	}
	return []harness.HostToolDefinition{
		{
			Name:        "read_file",
			Description: "Read a UTF-8 file from the active workspace.",
			Parameters:  object(map[string]interface{}{"path": text("Workspace-relative file path")}, "path"),
		},
		{
			Name:        "write_file",
			Description: "Replace a UTF-8 file in the active workspace.",
			Parameters: object(map[string]interface{}{
				"path": text("Workspace-relative file path"), "content": text("Complete replacement content"),
			}, "path", "content"),
		},
		{
			Name:        "list_files",
			Description: "List a directory in the active workspace.",
			Parameters:  object(map[string]interface{}{"path": text("Workspace-relative directory path")}),
		},
		{
			Name:        "browser_open",
			Description: "Open a URL in odela's browser pane.",
			Parameters:  object(map[string]interface{}{"url": text("HTTP or HTTPS URL")}, "url"),
		},
		{
			Name:        "browser_snapshot",
			Description: "Read the active browser pane's URL, title, and interactive elements.",
			Parameters:  object(map[string]interface{}{}),
		},
		{
			Name:        "clipboard_read",
			Description: "Read the system clipboard as text.",
			Parameters:  object(map[string]interface{}{}),
		},
		{
			Name:        "clipboard_write",
			Description: "Replace the system clipboard with text.",
			Parameters:  object(map[string]interface{}{"text": text("Text to copy")}, "text"),
		},
	}
}

// hostURISchemes maps a virtual workspace URI to the active session root.
func hostURISchemes() []harness.HostURIScheme {
	return []harness.HostURIScheme{{
		Scheme:      "workspace",
		Description: "Read and write files under the active workspace root.",
		Writable:    true,
		ContentType: "text/plain",
	}}
}
