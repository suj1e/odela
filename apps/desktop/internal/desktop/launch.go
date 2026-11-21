package desktop

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"time"

	"github.com/egoist/mygo"

	"github.com/suj1e/odela/apps/desktop/internal/client"
)

// Launcher starts the core daemon when the desktop cannot connect to it. Tests
// replace it with a fake; the default locates and starts cored.
type Launcher interface {
	Launch(ctx context.Context) error
}

// LaunchFunc adapts a function to Launcher.
type LaunchFunc func(ctx context.Context) error

// Launch implements Launcher.
func (f LaunchFunc) Launch(ctx context.Context) error { return f(ctx) }

func coredName() string {
	if runtime.GOOS == "windows" {
		return "cored.exe"
	}
	return "cored"
}

// locateCored checks the packaged resource first, then ODELA_CORED, then the
// development build. Packaging must place cored at
// mygo.App.Path(PathResources)/bin/cored.
func locateCored() (string, error) {
	var candidates []string
	if resources, err := mygo.App.Path(mygo.PathResources); err == nil {
		candidates = append(candidates, filepath.Join(resources, "bin", coredName()))
	}
	if path := os.Getenv("ODELA_CORED"); path != "" {
		candidates = append(candidates, path)
	}
	candidates = append(candidates,
		filepath.Join("build", "core", coredName()),
		filepath.Join("..", "..", "build", "core", coredName()),
	)
	for _, path := range candidates {
		info, err := os.Stat(path)
		if err != nil || !info.Mode().IsRegular() {
			continue
		}
		if runtime.GOOS != "windows" && info.Mode().Perm()&0o111 == 0 {
			continue
		}
		return path, nil
	}
	return "", fmt.Errorf("desktop: cored not found (checked %v)", candidates)
}

func launchCored(ctx context.Context) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	path, err := locateCored()
	if err != nil {
		return err
	}
	logPath, err := coreLogPath()
	if err != nil {
		return err
	}
	logFile, err := os.OpenFile(logPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o600)
	if err != nil {
		return fmt.Errorf("desktop: open core log: %w", err)
	}
	cmd := exec.Command(path)
	cmd.Stdin = nil
	cmd.Stdout = logFile
	cmd.Stderr = logFile
	detach(cmd)
	if err := cmd.Start(); err != nil {
		logFile.Close()
		return fmt.Errorf("desktop: start cored: %w", err)
	}
	// The child keeps its own descriptor; the parent does not wait for core.
	_ = logFile.Close()
	return cmd.Process.Release()
}

func logDir() (string, error) {
	base, err := mygo.App.Path(mygo.PathUserData)
	if err != nil {
		return "", err
	}
	dir := filepath.Join(base, "logs")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	return dir, nil
}

func coreLogPath() (string, error) {
	dir, err := logDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "core.log"), nil
}

func systemLauncher() Launcher { return LaunchFunc(launchCored) }

// waitForConnect retries connect while a freshly launched core opens its
// socket, up to wait.
func waitForConnect(ctx context.Context, connect ConnectFunc, wait time.Duration) (client.CoreClient, error) {
	deadline := time.Now().Add(wait)
	var lastErr error
	for {
		core, err := connect(ctx)
		if err == nil && core != nil {
			return core, nil
		}
		lastErr = err
		if time.Now().After(deadline) {
			if lastErr == nil {
				lastErr = fmt.Errorf("desktop: core did not answer")
			}
			return nil, lastErr
		}
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(100 * time.Millisecond):
		}
	}
}
