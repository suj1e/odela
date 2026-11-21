package main

import (
	"context"
	"flag"
	"log/slog"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/harness/fake"
	"github.com/suj1e/odela/apps/core/internal/harness/omp"
	"github.com/suj1e/odela/apps/core/internal/harness/pi"
	"github.com/suj1e/odela/apps/core/internal/session"
	"github.com/suj1e/odela/apps/core/internal/transport"
)

// main wires core together and yields to the transport loop. Business logic
// belongs in the internal packages, not here.
func main() {
	if err := run(); err != nil {
		slog.Error("cored exited", "error", err)
		os.Exit(1)
	}
}

func run() error {
	defaultSocket, err := transport.DefaultSocketPath()
	if err != nil {
		return err
	}
	defaultToken, err := transport.DefaultTokenPath()
	if err != nil {
		return err
	}
	socketPath := flag.String("socket", defaultSocket, "local IPC socket path")
	tokenPath := flag.String("token", defaultToken, "token file path")
	stateDir := flag.String("state", defaultStateDir(), "session state directory")
	flag.Parse()

	registry := harness.NewRegistry()
	if err := registry.Register(fake.New()); err != nil {
		return err
	}
	nativeDir := filepath.Join(*stateDir, "native")
	if err := registry.Register(omp.New(omp.Config{SessionDir: nativeDir})); err != nil {
		return err
	}
	if err := registry.Register(pi.New(pi.Config{SessionDir: nativeDir})); err != nil {
		return err
	}
	manager, err := session.NewManager(registry, session.Options{StateDir: *stateDir})
	if err != nil {
		return err
	}
	server, err := transport.NewServer(transport.Config{
		SocketPath: *socketPath,
		TokenPath:  *tokenPath,
	}, manager)
	if err != nil {
		manager.Close()
		return err
	}
	defer server.Close()
	defer manager.Close()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	slog.Info("cored listening", "socket", server.SocketPath(), "token", server.TokenPath())
	return server.Serve(ctx)
}

func defaultStateDir() string {
	base, err := os.UserConfigDir()
	if err != nil {
		base = os.TempDir()
	}
	return filepath.Join(base, "odela", "core")
}
