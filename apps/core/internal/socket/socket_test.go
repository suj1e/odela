package socket_test

import (
	"context"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/socket"
)

func TestDefaultAndResolvePaths(t *testing.T) {
	if got := socket.Default("/home/me/.odela", "linux"); got != filepath.Join("/home/me/.odela", "odela.sock") {
		t.Fatalf("unix default = %q", got)
	}
	if got := socket.Default("/home/me/.odela", "windows"); got != `\\.\pipe\odela` {
		t.Fatalf("windows default = %q", got)
	}
	if got := socket.Resolve("/data", "", "", "windows"); got != `\\.\pipe\odela` {
		t.Fatalf("resolve default windows = %q", got)
	}
	if got := socket.Resolve("/data", "", "/tmp/custom.sock", "linux"); got != "/tmp/custom.sock" {
		t.Fatalf("resolve env override = %q", got)
	}
	if got := socket.Resolve("/data", "/flag.sock", "/tmp/custom.sock", "linux"); got != "/flag.sock" {
		t.Fatalf("resolve flag override = %q", got)
	}
}

func TestFilesystemSocketListenDialRoundTrip(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "odela.sock")
	if err := socket.PrepareSocket(path); err != nil {
		t.Fatalf("PrepareSocket: %v", err)
	}
	ln, err := socket.Listen(path)
	if err != nil {
		t.Fatalf("Listen: %v", err)
	}
	defer ln.Close()
	defer socket.CleanupSocket(path)

	done := make(chan error, 1)
	go func() {
		conn, err := ln.Accept()
		if err != nil {
			done <- err
			return
		}
		defer conn.Close()
		buf := make([]byte, 5)
		_, err = io.ReadFull(conn, buf)
		if err == nil {
			_, err = conn.Write([]byte("pong"))
		}
		done <- err
	}()

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	conn, err := socket.Dial(ctx, path)
	if err != nil {
		t.Fatalf("Dial: %v", err)
	}
	if _, err := conn.Write([]byte("ping!")); err != nil {
		t.Fatalf("Write: %v", err)
	}
	buf := make([]byte, 4)
	if _, err := io.ReadFull(conn, buf); err != nil {
		t.Fatalf("Read: %v", err)
	}
	if string(buf) != "pong" {
		t.Fatalf("reply = %q", buf)
	}
	_ = conn.Close()
	if err := <-done; err != nil {
		t.Fatalf("server: %v", err)
	}
}

func TestPrepareSocketRefusesRegularFile(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("non-pipe socket path check uses unix socket file semantics")
	}
	path := filepath.Join(t.TempDir(), "not-a-socket")
	if err := os.WriteFile(path, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := socket.PrepareSocket(path); err == nil {
		t.Fatal("PrepareSocket removed a regular file")
	}
}

func TestWindowsPipeListenDialRoundTrip(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("windows named pipe test")
	}
	path := fmt.Sprintf(`\\.\pipe\odela-test-%d-%d`, os.Getpid(), time.Now().UnixNano())
	ln, err := socket.Listen(path)
	if err != nil {
		t.Fatalf("Listen pipe: %v", err)
	}
	defer ln.Close()

	done := make(chan error, 1)
	go func() {
		conn, err := ln.Accept()
		if err != nil {
			done <- err
			return
		}
		defer conn.Close()
		buf := make([]byte, 4)
		_, err = io.ReadFull(conn, buf)
		if err == nil {
			_, err = conn.Write([]byte("pong"))
		}
		done <- err
	}()

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	conn, err := socket.Dial(ctx, path)
	if err != nil {
		t.Fatalf("Dial pipe: %v", err)
	}
	if err := conn.SetDeadline(time.Now().Add(2 * time.Second)); err != nil {
		t.Fatalf("SetDeadline: %v", err)
	}
	if _, err := conn.Write([]byte("ping")); err != nil {
		t.Fatalf("Write: %v", err)
	}
	buf := make([]byte, 4)
	if _, err := io.ReadFull(conn, buf); err != nil {
		t.Fatalf("Read: %v", err)
	}
	if string(buf) != "pong" {
		t.Fatalf("reply = %q", buf)
	}
	_ = conn.Close()
	if err := <-done; err != nil {
		t.Fatalf("server: %v", err)
	}
}
