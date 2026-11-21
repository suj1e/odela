package control

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"time"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// CLIOptions tune the command-line front end. Zero values pick production
// defaults: Version, DefaultPaths, os.Stdin, a 300ms running probe and a 30s
// request.
type CLIOptions struct {
	Version        string
	Paths          *Paths
	Stdin          io.Reader
	ProbeTimeout   time.Duration
	RequestTimeout time.Duration
}

// Usage is the text printed for `odela --help`.
const Usage = `usage:
  odela --skills [--json]
  odela status [--json]
  odela pane list|open <name>|close <name>|focus <name>
  odela browser tabs list|new [url]|close <tabId>|select <tabId>
  odela browser history list [--limit n]|clear
  odela browser open <url>|navigate <url>|reload|back|forward
  odela browser find <text> [--backward]|zoom <percent>
  odela browser click <selector>|fill <selector> <text>|type <selector> <text>
  odela browser press <key>|snapshot [--json]|screenshot [--output <path>]
  odela browser eval <script>|content --file <path>|--stdin
  odela files reveal <path>|open <path>

browser content --stdin reads the HTML page from standard input.
Pane names: chat, browser, files, terminal.
Exit codes: 0 ok, 2 app not running, 3 invalid argument, 4 permission denied.`

// RunCLI executes one command line and returns the process exit code.
func RunCLI(argv []string, stdout, stderr io.Writer, opts CLIOptions) int {
	version := opts.Version
	if version == "" {
		version = Version
	}

	inv, parseErr := ParseCLI(argv)
	if parseErr != nil {
		fmt.Fprintf(stderr, "odela: %v\n", parseErr)
		return ExitCode(parseErr)
	}
	if inv.Help {
		fmt.Fprintln(stdout, Usage)
		return ExitOK
	}
	if err := applyBrowserContentStdin(&inv, opts.Stdin); err != nil {
		fmt.Fprintf(stderr, "odela: %v\n", err)
		return ExitCode(err)
	}

	paths, err := resolvePaths(opts.Paths)
	if err != nil {
		fmt.Fprintf(stderr, "odela: %v\n", err)
		return ExitError
	}

	if inv.Skills {
		probeTimeout := opts.ProbeTimeout
		if probeTimeout <= 0 {
			probeTimeout = 300 * time.Millisecond
		}
		ctx, cancel := context.WithTimeout(context.Background(), probeTimeout)
		running := Running(ctx, paths)
		cancel()

		manifest := Manifest(version, running)
		if inv.JSON {
			if err := writeJSON(stdout, manifest); err != nil {
				fmt.Fprintf(stderr, "odela: %v\n", err)
				return ExitError
			}
			return ExitOK
		}
		writeSkills(stdout, manifest)
		return ExitOK
	}

	requestTimeout := opts.RequestTimeout
	if requestTimeout <= 0 {
		requestTimeout = 30 * time.Second
	}
	ctx, cancel := context.WithTimeout(context.Background(), requestTimeout)
	defer cancel()

	client := NewClient(ClientConfig{Paths: paths})
	data, err := client.Do(ctx, inv.Command, inv.Args)
	if err != nil {
		// status is the one command that answers without the app running.
		if inv.Command == protocol.CommandStatus && IsCode(err, protocol.ControlErrorNotRunning) {
			data = offlineStatus(version)
		} else {
			fmt.Fprintf(stderr, "odela: %v\n", err)
			return ExitCode(err)
		}
	}

	if inv.JSON {
		if err := writeJSON(stdout, data); err != nil {
			fmt.Fprintf(stderr, "odela: %v\n", err)
			return ExitError
		}
		return ExitOK
	}
	writeHuman(stdout, inv.Command, data)
	return ExitOK
}

func applyBrowserContentStdin(inv *Invocation, stdin io.Reader) *Error {
	if inv.Command != protocol.CommandBrowserContent {
		return nil
	}
	wantsStdin, _ := inv.Args["stdin"].(bool)
	if !wantsStdin {
		return nil
	}
	if stdin == nil {
		stdin = os.Stdin
	}
	data, err := io.ReadAll(stdin)
	if err != nil {
		return NewError(protocol.ControlErrorInternal, "read browser content from stdin: %v", err)
	}
	if len(bytes.TrimSpace(data)) == 0 {
		return NewError(protocol.ControlErrorInvalidArgument, "browser content --stdin received empty HTML")
	}
	inv.Args["html"] = string(data)
	return nil
}

func resolvePaths(p *Paths) (Paths, error) {
	if p != nil {
		if p.Socket == "" || p.Token == "" {
			return Paths{}, fmt.Errorf("control: both socket and token paths are required")
		}
		return *p, nil
	}
	return DefaultPaths()
}

func writeJSON(w io.Writer, value any) error {
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	return enc.Encode(value)
}

func writeSkills(w io.Writer, manifest protocol.SkillsManifest) {
	running := "no"
	if manifest.Running {
		running = "yes"
	}
	fmt.Fprintf(w, "odela %s (skills schema %s, app running: %s)\n\n", manifest.AppVersion, manifest.SchemaVersion, running)
	for _, command := range manifest.Commands {
		args := ""
		for i, arg := range command.Args {
			if i == 0 {
				args = "  args:"
			} else {
				args += ","
			}
			args += " " + arg.Name
			if !arg.Required {
				args += "?"
			}
		}
		fmt.Fprintf(w, "%-24s %-8s %s%s\n", command.Name, command.Permission, command.Summary, args)
	}
}

func writeHuman(w io.Writer, command protocol.ControlCommandName, data map[string]any) {
	switch command {
	case protocol.CommandStatus:
		writeStatus(w, data)
	case protocol.CommandPaneList:
		writePanes(w, data["panes"])
	default:
		_ = writeJSON(w, data)
	}
}

func writeStatus(w io.Writer, data map[string]any) {
	app, _ := data["app"].(map[string]any)
	running := app["running"] == true
	version, _ := app["version"].(string)
	fmt.Fprintf(w, "app: running=%t version=%s\n", running, version)
	writePanes(w, data["panes"])
	sessions, _ := data["sessions"].([]any)
	if len(sessions) > 0 {
		fmt.Fprintf(w, "sessions: %d\n", len(sessions))
	}
}

func writePanes(w io.Writer, value any) {
	panes, _ := value.([]any)
	if len(panes) == 0 {
		fmt.Fprintln(w, "panes: none")
		return
	}
	fmt.Fprintln(w, "panes:")
	for _, raw := range panes {
		pane, ok := raw.(map[string]any)
		if !ok {
			continue
		}
		id, _ := pane["id"].(string)
		kind, _ := pane["kind"].(string)
		title, _ := pane["title"].(string)
		marker := ""
		if pane["focused"] == true {
			marker = " *"
		}
		visible := ""
		if pane["visible"] == false {
			visible = " (hidden)"
		}
		fmt.Fprintf(w, "  %s\t%s\t%s%s%s\n", id, kind, title, marker, visible)
	}
}

// offlineStatus is the contract-shaped answer for `odela status` when the app
// is not running: app.running is false and there are no panes or sessions.
func offlineStatus(version string) map[string]any {
	return map[string]any{
		"app": map[string]any{
			"running": false,
			"version": version,
		},
		"panes":    []any{},
		"sessions": []any{},
	}
}
