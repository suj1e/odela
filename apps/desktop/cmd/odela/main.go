// Command odela is the desktop control CLI. It parses ADR-0005 commands and
// talks to the running desktop over its user-local control socket.
package main

import (
	"os"

	"github.com/suj1e/odela/apps/desktop/internal/control"
)

// version is the appVersion reported by `odela --skills`; installers may
// override it with -ldflags "-X main.version=...".
var version = control.Version

func main() {
	os.Exit(control.RunCLI(os.Args[1:], os.Stdout, os.Stderr, control.CLIOptions{Version: version}))
}
