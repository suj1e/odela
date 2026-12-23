package daemon

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"time"

	"github.com/suj1e/odela/apps/core/internal/socket"
)

type lockPayload struct {
	PID    int    `json:"pid"`
	Socket string `json:"socket"`
}

type instanceLock struct {
	path string
}

func acquireLock(path, socketPath string, logger *slog.Logger) (*instanceLock, error) {
	for attempt := 0; attempt < 2; attempt++ {
		f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
		if err == nil {
			payload, _ := json.Marshal(lockPayload{PID: os.Getpid(), Socket: socketPath})
			_, _ = f.Write(payload)
			_ = f.Close()
			return &instanceLock{path: path}, nil
		}
		if !errors.Is(err, os.ErrExist) {
			return nil, err
		}
		probe := socketPath
		if data, readErr := os.ReadFile(path); readErr == nil {
			var existing lockPayload
			if json.Unmarshal(data, &existing) == nil && existing.Socket != "" {
				probe = existing.Socket
			}
		}
		ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
		conn, dialErr := socket.Dial(ctx, probe)
		cancel()
		if dialErr == nil {
			_ = conn.Close()
			return nil, fmt.Errorf("odela daemon already running (socket %s)", probe)
		}
		logger.Warn("removing stale instance lock", "path", path, "socket", probe)
		if rmErr := os.Remove(path); rmErr != nil && !errors.Is(rmErr, os.ErrNotExist) {
			return nil, rmErr
		}
	}
	return nil, errors.New("unable to acquire instance lock")
}

func (l *instanceLock) Release() {
	if l != nil {
		_ = os.Remove(l.path)
	}
}
