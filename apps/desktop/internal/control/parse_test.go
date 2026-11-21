package control

import (
	"testing"

	"github.com/suj1e/odela/apps/desktop/internal/protocol"
)

// canonicalArgs is one valid command line per contract command.
var canonicalArgs = []struct {
	command protocol.ControlCommandName
	argv    []string
}{
	{protocol.CommandStatus, []string{"status"}},
	{protocol.CommandPaneList, []string{"pane", "list"}},
	{protocol.CommandPaneOpen, []string{"pane", "open", "browser"}},
	{protocol.CommandPaneClose, []string{"pane", "close", "browser"}},
	{protocol.CommandPaneFocus, []string{"pane", "focus", "browser"}},
	{protocol.CommandBrowserTabsList, []string{"browser", "tabs", "list"}},
	{protocol.CommandBrowserTabsNew, []string{"browser", "tabs", "new", "https://example.com"}},
	{protocol.CommandBrowserTabsClose, []string{"browser", "tabs", "close", "tab-1"}},
	{protocol.CommandBrowserTabsSelect, []string{"browser", "tabs", "select", "tab-1"}},
	{protocol.CommandBrowserHistoryList, []string{"browser", "history", "list", "--limit", "5"}},
	{protocol.CommandBrowserHistoryClear, []string{"browser", "history", "clear"}},
	{protocol.CommandBrowserOpen, []string{"browser", "open", "https://example.com"}},
	{protocol.CommandBrowserNavigate, []string{"browser", "navigate", "http://example.com/x"}},
	{protocol.CommandBrowserReload, []string{"browser", "reload", "--tab-id", "tab-1"}},
	{protocol.CommandBrowserBack, []string{"browser", "back"}},
	{protocol.CommandBrowserForward, []string{"browser", "forward"}},
	{protocol.CommandBrowserFind, []string{"browser", "find", "needle", "--backward"}},
	{protocol.CommandBrowserZoom, []string{"browser", "zoom", "125"}},
	{protocol.CommandBrowserClick, []string{"browser", "click", "#submit"}},
	{protocol.CommandBrowserFill, []string{"browser", "fill", "#q", "hello"}},
	{protocol.CommandBrowserType, []string{"browser", "type", "#q", "hello"}},
	{protocol.CommandBrowserPress, []string{"browser", "press", "Enter"}},
	{protocol.CommandBrowserSnapshot, []string{"browser", "snapshot", "--json"}},
	{protocol.CommandBrowserScreenshot, []string{"browser", "screenshot", "--output", "/tmp/page.png"}},
	{protocol.CommandBrowserEval, []string{"browser", "eval", "1 + 1"}},
	{protocol.CommandBrowserContent, []string{"browser", "content", "--stdin"}},
	{protocol.CommandFilesReveal, []string{"files", "reveal", "/tmp/a.txt"}},
	{protocol.CommandFilesOpen, []string{"files", "open", "/tmp/a.txt"}},
}

func TestAllCommandNamesParse(t *testing.T) {
	seen := make(map[protocol.ControlCommandName]bool, len(canonicalArgs))
	for _, tc := range canonicalArgs {
		inv, err := ParseCLI(tc.argv)
		if err != nil {
			t.Fatalf("ParseCLI(%q): %v", tc.argv, err)
		}
		if inv.Command != tc.command {
			t.Errorf("ParseCLI(%q) command = %q, want %q", tc.argv, inv.Command, tc.command)
		}
		seen[tc.command] = true
	}

	for _, spec := range Commands() {
		if !seen[spec.Name] {
			t.Errorf("command %q has no CLI parse case", spec.Name)
		}
	}
	if len(seen) != len(Commands()) {
		t.Errorf("parsed %d commands, table has %d", len(seen), len(Commands()))
	}
	if len(Commands()) != 28 {
		t.Fatalf("command specs = %d, want the 28 contract commands", len(Commands()))
	}
}

func TestCommandSpecsMatchContract(t *testing.T) {
	for _, spec := range Commands() {
		if !spec.Name.Valid() {
			t.Errorf("command %q is not in the contract enum", spec.Name)
		}
		if spec.Summary == "" {
			t.Errorf("command %q has no summary", spec.Name)
		}
		if !spec.Category.Valid() {
			t.Errorf("command %q has invalid category %q", spec.Name, spec.Category)
		}
		if !spec.Permission.Valid() {
			t.Errorf("command %q has invalid permission %q", spec.Name, spec.Permission)
		}
		for _, arg := range spec.Args {
			if !arg.Type.Valid() {
				t.Errorf("command %q arg %q has invalid type %q", spec.Name, arg.Name, arg.Type)
			}
		}
	}
}

func TestParseRejectsInvalidArguments(t *testing.T) {
	cases := [][]string{
		{"pane", "open"},
		{"pane", "open", "nope"},
		{"pane", "list", "extra"},
		{"browser", "open"},
		{"browser", "open", "file:///etc/passwd"},
		{"browser", "navigate", "javascript:alert(1)"},
		{"browser", "content"},
		{"browser", "content", "--file", "a.html", "--stdin"},
		{"browser", "tabs", "close", "--nope"},
		{"browser", "history", "list", "--limit", "many"},
		{"browser", "zoom", "big"},
		{"files", "open"},
		{"nonsense"},
		{"--skills", "extra"},
		{"--bogus"},
	}
	for _, argv := range cases {
		_, err := ParseCLI(argv)
		if err == nil {
			t.Errorf("ParseCLI(%q) accepted invalid arguments", argv)
			continue
		}
		if got := ExitCode(err); got != ExitInvalidArgument {
			t.Errorf("ParseCLI(%q) exit = %d, want %d", argv, got, ExitInvalidArgument)
		}
	}
}

func TestParseOptionals(t *testing.T) {
	inv, err := ParseCLI([]string{"browser", "tabs", "new"})
	if err != nil {
		t.Fatalf("tabs new without URL: %v", err)
	}
	if _, ok := inv.Args["url"]; ok {
		t.Fatalf("tabs new without URL set url = %v", inv.Args["url"])
	}

	inv, err = ParseCLI([]string{"browser", "find", "needle"})
	if err != nil {
		t.Fatalf("find: %v", err)
	}
	if inv.Args["forward"] != true {
		t.Fatalf("find forward = %v, want true", inv.Args["forward"])
	}

	inv, err = ParseCLI([]string{"browser", "content", "--file=/tmp/a.html"})
	if err != nil {
		t.Fatalf("content --file=: %v", err)
	}
	if inv.Args["file"] != "/tmp/a.html" {
		t.Fatalf("content file = %v", inv.Args["file"])
	}

	inv, err = ParseCLI([]string{"browser", "snapshot", "--json"})
	if err != nil {
		t.Fatalf("snapshot: %v", err)
	}
	if !inv.JSON {
		t.Fatal("snapshot --json did not set JSON output")
	}
}

func TestManifestShape(t *testing.T) {
	manifest := Manifest("9.9.9", false)
	if manifest.SchemaVersion != protocol.SkillsSchemaVersionV1 {
		t.Errorf("schemaVersion = %q", manifest.SchemaVersion)
	}
	if manifest.AppVersion != "9.9.9" {
		t.Errorf("appVersion = %q", manifest.AppVersion)
	}
	if manifest.Running {
		t.Error("running = true, want false")
	}
	if len(manifest.Commands) != 28 {
		t.Fatalf("commands = %d, want 28", len(manifest.Commands))
	}
	for _, command := range manifest.Commands {
		if command.Args == nil {
			t.Errorf("command %q has nil args; contract wants []", command.Name)
		}
	}
}

func TestParseSkills(t *testing.T) {
	inv, err := ParseCLI([]string{"--skills", "--json"})
	if err != nil {
		t.Fatalf("--skills --json: %v", err)
	}
	if !inv.Skills || !inv.JSON {
		t.Fatalf("skills=%t json=%t, want true/true", inv.Skills, inv.JSON)
	}
}
