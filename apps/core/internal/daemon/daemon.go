// Package daemon wires the local socket server, bot service and lifecycle.
package daemon

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"runtime"
	"sync"

	"github.com/suj1e/odela/apps/core/internal/hc"
	"github.com/suj1e/odela/apps/core/internal/hub"
	"github.com/suj1e/odela/apps/core/internal/rpc"
	"github.com/suj1e/odela/apps/core/internal/service"
	"github.com/suj1e/odela/apps/core/internal/socket"
	"github.com/suj1e/odela/apps/core/internal/store"
)

// Options configures one daemon run. Empty fields fall back to env/home defaults.
type Options struct {
	DataDir       string
	SocketPath    string
	WorkspaceRoot string
	HCPath        string
	Agent         string
	Logger        *slog.Logger
}

// Run starts the daemon and blocks until ctx is cancelled or a fatal error.
func Run(ctx context.Context, opts Options) error {
	logger := opts.Logger
	if logger == nil {
		logger = slog.New(slog.NewTextHandler(io.Discard, nil))
	}
	home, err := os.UserHomeDir()
	if err != nil && (opts.DataDir == "" || opts.WorkspaceRoot == "") {
		return fmt.Errorf("resolve home dir: %w", err)
	}
	dataDir := opts.DataDir
	if dataDir == "" {
		dataDir = filepath.Join(home, ".odela")
	}
	dataAbs, err := filepath.Abs(dataDir)
	if err != nil {
		return fmt.Errorf("resolve data dir: %w", err)
	}
	workspaceRoot := opts.WorkspaceRoot
	if workspaceRoot == "" {
		workspaceRoot = filepath.Join(home, "odela-workspace")
	}
	workspaceAbs, err := filepath.Abs(workspaceRoot)
	if err != nil {
		return fmt.Errorf("resolve workspace root: %w", err)
	}
	st, err := store.New(dataAbs, logger)
	if err != nil {
		return fmt.Errorf("open data dir: %w", err)
	}
	cfg, err := st.EnsureConfig()
	if err != nil {
		return err
	}
	agent := opts.Agent
	if agent == "" {
		agent = cfg.DefaultAgent
	}
	sockPath := opts.SocketPath
	if sockPath == "" {
		sockPath = socket.Resolve(dataAbs, "", os.Getenv("ODELA_SOCKET"), runtime.GOOS)
	}
	if !socket.IsPipe(sockPath) {
		absSock, absErr := filepath.Abs(sockPath)
		if absErr != nil {
			return fmt.Errorf("resolve socket path: %w", absErr)
		}
		sockPath = absSock
		if err := os.MkdirAll(filepath.Dir(sockPath), 0o755); err != nil {
			return fmt.Errorf("create socket dir: %w", err)
		}
	}
	lock, err := acquireLock(filepath.Join(dataAbs, "odela.lock"), sockPath, logger)
	if err != nil {
		return err
	}
	defer lock.Release()
	if err := socket.PrepareSocket(sockPath); err != nil {
		return err
	}
	listener, err := socket.Listen(sockPath)
	if err != nil {
		return fmt.Errorf("listen %s: %w", sockPath, err)
	}
	defer listener.Close()
	defer socket.CleanupSocket(sockPath)

	h := hub.New()
	client := hc.New(opts.HCPath)
	defer client.Close()
	svc := service.New(service.Options{
		Store:         st,
		HC:            client,
		Hub:           h,
		Logger:        logger,
		WorkspaceRoot: workspaceAbs,
		SocketPath:    sockPath,
		Agent:         agent,
	})
	if err := svc.Init(ctx); err != nil {
		return err
	}
	watchCtx, cancelWatch := context.WithCancel(ctx)
	defer cancelWatch()
	var watchWG sync.WaitGroup
	watchWG.Add(1)
	go func() {
		defer watchWG.Done()
		client.WatchEvents(watchCtx, hc.ManagedFilterLabels(), hc.EventHandlers{
			Snapshot: svc.OnHCSnapshot,
			Event:    svc.OnHCEvent,
			OnError: func(err error) {
				logger.Warn("hc event stream reconnecting", "err", err)
			},
		})
	}()
	logger.Info("odela daemon listening", "socket", sockPath, "data_dir", dataAbs, "workspace_root", workspaceAbs)
	server := rpc.New(listener, svc, h, logger)
	serveErr := server.Serve(ctx)
	cancelWatch()
	watchWG.Wait()
	if serveErr != nil && !errors.Is(serveErr, context.Canceled) && ctx.Err() == nil {
		return serveErr
	}
	return nil
}
