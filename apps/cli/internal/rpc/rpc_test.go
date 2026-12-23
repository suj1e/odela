package rpc_test

import (
	"context"
	"encoding/json"
	"errors"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/cli/internal/daemontest"
	"github.com/suj1e/odela/apps/cli/internal/rpc"
)

func TestResolveSocketPriority(t *testing.T) {
	homeDir := filepath.Join(t.TempDir(), "home")
	t.Setenv("ODELA_HOME", homeDir)
	t.Setenv("ODELA_SOCKET", "")
	flagPath := filepath.Join(t.TempDir(), "flag.sock")
	got, err := rpc.ResolveSocket(flagPath, "")
	if err != nil || got != flagPath {
		t.Fatalf("flag 优先失败: got=%q err=%v", got, err)
	}

	envPath := filepath.Join(t.TempDir(), "env.sock")
	t.Setenv("ODELA_SOCKET", envPath)
	got, err = rpc.ResolveSocket("", "")
	if err != nil || got != envPath {
		t.Fatalf("ODELA_SOCKET 覆盖失败: got=%q err=%v", got, err)
	}

	t.Setenv("ODELA_SOCKET", "")
	got, err = rpc.ResolveSocket("", "")
	if err != nil {
		t.Fatalf("默认 socket 解析失败: %v", err)
	}
	if runtime.GOOS == "windows" {
		if got != `\\.\pipe\odela` {
			t.Fatalf("Windows 默认应为 named pipe，得到 %q", got)
		}
		return
	}
	if want := filepath.Join(homeDir, "odela.sock"); got != want {
		t.Fatalf("Unix 默认应为 <ODELA_HOME>/odela.sock，want=%q got=%q", want, got)
	}

	dataDir := filepath.Join(t.TempDir(), "data")
	got, err = rpc.ResolveSocket("", dataDir)
	if err != nil || got != filepath.Join(dataDir, "odela.sock") {
		t.Fatalf("--data-dir 应影响默认 socket: got=%q err=%v", got, err)
	}
}

func TestCallSuccessAndError(t *testing.T) {
	daemon := daemontest.NewFakeDaemon()
	server, err := daemontest.StartTemp(daemon.Handler())
	if err != nil {
		t.Fatalf("启动 fake daemon 失败: %v", err)
	}
	defer server.Close()

	client := rpc.NewClient(server.SocketPath(), "", false)
	var result json.RawMessage
	if err := client.Call(context.Background(), "bots.list", map[string]any{}, &result); err != nil {
		t.Fatalf("bots.list 失败: %v", err)
	}
	if !strings.Contains(string(result), `"bots":[]`) {
		t.Fatalf("结果不符: %s", result)
	}

	err = client.Call(context.Background(), "bots.delete", map[string]any{"id": "nope"}, &result)
	var rpcErr *rpc.Error
	if !errors.As(err, &rpcErr) {
		t.Fatalf("期望 *rpc.Error，得到 %v", err)
	}
	if rpcErr.Code != -32001 || rpcErr.Message != "bot not found: nope" {
		t.Fatalf("错误对象不符: %+v", rpcErr)
	}
	if !strings.Contains(string(rpcErr.Data), `"kind":"bot_not_found"`) {
		t.Fatalf("错误应带 data.kind: %s", rpcErr.Data)
	}
}

func TestCallWithoutDaemonReportsHowToStart(t *testing.T) {
	missing := filepath.Join(t.TempDir(), "missing.sock")
	client := rpc.NewClient(missing, t.TempDir(), true)
	client.SetTimeout(500_000_000)
	err := client.Call(context.Background(), "bots.list", map[string]any{}, nil)
	if err == nil {
		t.Fatal("期望连接失败")
	}
	if !strings.Contains(err.Error(), "odelad serve") {
		t.Fatalf("错误应提示运行 odelad serve，得到: %v", err)
	}
}
