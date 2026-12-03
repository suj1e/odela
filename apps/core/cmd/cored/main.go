package main

import (
	"context"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"

	"github.com/suj1e/odela/apps/core/internal/harness"
	"github.com/suj1e/odela/apps/core/internal/harness/fake"
	"github.com/suj1e/odela/apps/core/internal/harness/omp"
	"github.com/suj1e/odela/apps/core/internal/harness/pi"
	"github.com/suj1e/odela/apps/core/internal/remote"
	"github.com/suj1e/odela/apps/core/internal/session"
	"github.com/suj1e/odela/apps/core/internal/transport"
)

// version is stamped by the desktop release build so the app can detect and
// replace a core left running from a previous install.
var version = "dev"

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
	remoteEnabled := flag.Bool("remote", true, "serve the loopback mobile gateway")
	showVersion := flag.Bool("version", false, "print the core version")
	flag.Parse()
	if *showVersion {
		fmt.Println(version)
		return nil
	}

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
		Version:    version,
	}, manager)
	if err != nil {
		manager.Close()
		return err
	}
	defer server.Close()
	defer manager.Close()

	var remoteServer *remote.Server
	if *remoteEnabled {
		remoteServer, err = remote.NewServer(remote.Config{
			InfoPath: filepath.Join(filepath.Dir(*socketPath), "remote.json"),
		}, manager)
		if err != nil {
			return err
		}
		defer remoteServer.Close()
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	serveCtx, cancelServe := context.WithCancel(ctx)
	defer cancelServe()
	if remoteServer != nil {
		go func() {
			if err := remoteServer.Serve(serveCtx); err != nil {
				slog.Error("cored remote stopped", "error", err)
				cancelServe()
			}
		}()
		slog.Info("cored remote listening", "addr", remoteServer.Addr(), "info", remoteServer.InfoPath())
	}

	slog.Info("cored listening", "socket", server.SocketPath(), "token", server.TokenPath())
	return server.Serve(serveCtx)
}

func defaultStateDir() string {
	base, err := os.UserConfigDir()
	if err != nil {
		base = os.TempDir()
	}
	return filepath.Join(base, "odela", "core")
}
