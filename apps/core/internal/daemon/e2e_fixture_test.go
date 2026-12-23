package daemon_test

import (
	"bufio"
	"bytes"
	"context"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/daemon"
	"github.com/suj1e/odela/apps/core/internal/fakehc"
	"github.com/suj1e/odela/apps/core/internal/socket"
)

type fixture struct {
	base       string
	dataDir    string
	wsRoot     string
	socketPath string
	statePath  string
	hcPath     string
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	exe, err := os.Executable()
	if err != nil {
		t.Fatalf("os.Executable: %v", err)
	}
	base := t.TempDir()
	f := &fixture{
		base:       base,
		dataDir:    filepath.Join(base, "data"),
		wsRoot:     filepath.Join(base, "workspace"),
		socketPath: filepath.Join(base, "odela.sock"),
		statePath:  filepath.Join(base, "fake-hc.json"),
		hcPath:     exe,
	}
	t.Setenv("ODELA_FAKE_HC", "1")
	t.Setenv("ODELA_FAKE_HC_STATE", f.statePath)
	return f
}

func (f *fixture) options() daemon.Options {
	return daemon.Options{
		DataDir:       f.dataDir,
		SocketPath:    f.socketPath,
		WorkspaceRoot: f.wsRoot,
		HCPath:        f.hcPath,
		Agent:         "pi",
		Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
	}
}

func (f *fixture) state(t *testing.T) fakehc.State {
	t.Helper()
	st, err := fakehc.ReadState(f.statePath)
	if err != nil {
		t.Fatalf("ReadState: %v", err)
	}
	return st
}

func (f *fixture) update(t *testing.T, fn func(*fakehc.State)) {
	t.Helper()
	if err := fakehc.WithState(f.statePath, func(st *fakehc.State) error {
		fn(st)
		return nil
	}); err != nil {
		t.Fatalf("update fake state: %v", err)
	}
}

func findTerminalByName(st fakehc.State, name string) (string, *fakehc.Terminal) {
	for id, term := range st.Terminals {
		if term.Name == name {
			return id, term
		}
	}
	return "", nil
}

type runningDaemon struct {
	f       *fixture
	cancel  context.CancelFunc
	done    chan error
	stopped bool
}

func (f *fixture) start(t *testing.T) *runningDaemon {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- daemon.Run(ctx, f.options()) }()
	d := &runningDaemon{f: f, cancel: cancel, done: done}
	t.Cleanup(func() { d.stop(t) })
	waitUntilReady(t, d)
	return d
}

func (d *runningDaemon) stop(t *testing.T) {
	t.Helper()
	if d.stopped {
		return
	}
	d.stopped = true
	d.cancel()
	select {
	case err := <-d.done:
		if err != nil {
			t.Errorf("daemon.Run returned error: %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Errorf("daemon did not stop in time")
	}
}

func waitUntilReady(t *testing.T, d *runningDaemon) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		select {
		case err := <-d.done:
			t.Fatalf("daemon exited before ready: %v", err)
		default:
		}
		ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
		conn, err := socket.Dial(ctx, d.f.socketPath)
		cancel()
		if err != nil {
			time.Sleep(15 * time.Millisecond)
			continue
		}
		_ = conn.SetDeadline(time.Now().Add(2 * time.Second))
		req := `{"jsonrpc":"2.0","id":1,"method":"bots.list","params":{}}` + "\n"
		_, _ = conn.Write([]byte(req))
		line, readErr := bufio.NewReader(conn).ReadBytes('\n')
		_ = conn.Close()
		if readErr == nil && bytes.Contains(line, []byte(`"result"`)) {
			return
		}
		time.Sleep(15 * time.Millisecond)
	}
	t.Fatalf("daemon did not become ready on %s", d.f.socketPath)
}
