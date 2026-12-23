// Command odelad is odela's local daemon: Bot registry, JSONL timeline,
// hc CLI integration, local socket JSON-RPC server and NDJSON event stream.
package main

import (
	"context"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"syscall"

	"github.com/suj1e/odela/apps/core/internal/daemon"
	"github.com/suj1e/odela/apps/core/internal/socket"
)

// version is overridable with -ldflags "-X main.version=<ver>".
var version = "dev"

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "odelad:", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) > 0 && args[0] == "serve" {
		args = args[1:]
	}
	fs := flag.NewFlagSet("odelad serve", flag.ContinueOnError)
	fs.SetOutput(os.Stderr)
	socketFlag := fs.String("socket", "", "override local socket path (default: unix <ODELA_HOME>/odela.sock, windows \\\\.\\pipe\\odela)")
	dataDirFlag := fs.String("data-dir", "", "data directory (default: ODELA_HOME or ~/.odela)")
	workspaceFlag := fs.String("workspace-root", "", "bot workspace root (default: ODELA_WORKSPACE_ROOT or ~/odela-workspace)")
	hcFlag := fs.String("hc", "", "hc executable path (default: ODELA_HC or hc)")
	agentFlag := fs.String("agent", "", "default agent command (default: config.json default_agent)")
	versionFlag := fs.Bool("version", false, "print version and exit")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if *versionFlag {
		fmt.Println("odelad", version)
		return nil
	}
	if fs.NArg() > 0 {
		return fmt.Errorf("unexpected argument %q (usage: odelad [serve] [flags])", fs.Arg(0))
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return fmt.Errorf("resolve home dir: %w", err)
	}
	dataDir := *dataDirFlag
	if dataDir == "" {
		if env := os.Getenv("ODELA_HOME"); env != "" {
			dataDir = env
		} else {
			dataDir = filepath.Join(home, ".odela")
		}
	}
	dataAbs, err := filepath.Abs(dataDir)
	if err != nil {
		return fmt.Errorf("resolve data dir: %w", err)
	}
	workspaceRoot := *workspaceFlag
	if workspaceRoot == "" {
		if env := os.Getenv("ODELA_WORKSPACE_ROOT"); env != "" {
			workspaceRoot = env
		} else {
			workspaceRoot = filepath.Join(home, "odela-workspace")
		}
	}
	socketPath := *socketFlag
	if socketPath == "" {
		socketPath = socket.Resolve(dataAbs, "", os.Getenv("ODELA_SOCKET"), runtime.GOOS)
	}
	hcPath := *hcFlag
	if hcPath == "" {
		if env := os.Getenv("ODELA_HC"); env != "" {
			hcPath = env
		} else {
			hcPath = "hc"
		}
	}
	logger := slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: slog.LevelInfo}))
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	return daemon.Run(ctx, daemon.Options{
		DataDir:       dataAbs,
		SocketPath:    socketPath,
		WorkspaceRoot: workspaceRoot,
		HCPath:        hcPath,
		Agent:         *agentFlag,
		Logger:        logger,
	})
}
