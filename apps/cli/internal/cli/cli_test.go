package cli_test

import (
	"bytes"
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/cli/internal/cli"
	"github.com/suj1e/odela/apps/cli/internal/daemontest"
)

type testEnv struct {
	daemon *daemontest.FakeDaemon
	sock   string
}

func startEnv(t *testing.T) *testEnv {
	t.Helper()
	daemon := daemontest.NewFakeDaemon()
	server, err := daemontest.StartTemp(daemon.Handler())
	if err != nil {
		t.Fatalf("启动 fake daemon 失败: %v", err)
	}
	t.Cleanup(server.Close)
	t.Setenv("ODELA_SOCKET", "")
	return &testEnv{daemon: daemon, sock: server.SocketPath()}
}

func run(t *testing.T, args ...string) (int, string, string) {
	t.Helper()
	var stdout, stderr bytes.Buffer
	code := cli.Run(context.Background(), args, strings.NewReader(""), &stdout, &stderr)
	return code, stdout.String(), stderr.String()
}

func parseJSON(t *testing.T, raw string) map[string]any {
	t.Helper()
	var out map[string]any
	if err := json.Unmarshal([]byte(raw), &out); err != nil {
		t.Fatalf("输出不是合法 JSON 对象: %v\n%s", err, raw)
	}
	return out
}

type sendResult struct {
	Message struct {
		ID string `json:"id"`
	} `json:"message"`
	Delivered bool           `json:"delivered"`
	Notice    map[string]any `json:"notice"`
}

func TestBotsLifecycleAndMessages(t *testing.T) {
	env := startEnv(t)

	code, out, errOut := run(t, "--socket", env.sock, "bots", "ls")
	if code != 0 || errOut != "" {
		t.Fatalf("bots ls 失败: code=%d stderr=%q", code, errOut)
	}
	if !strings.Contains(out, `"bots": []`) {
		t.Fatalf("bots ls 应输出空列表 JSON: %s", out)
	}

	code, out, _ = run(t, "--socket", env.sock, "bots", "new", "--name", "work")
	if code != 0 || !strings.Contains(out, `"name": "work"`) {
		t.Fatalf("bots new 失败: code=%d out=%s", code, out)
	}
	if !strings.Contains(out, `"status": null`) {
		t.Fatalf("无报告状态应为 status:null: %s", out)
	}
	call, ok := env.daemon.LastCall("bots.create")
	if !ok || call.Params["name"] != "work" {
		t.Fatalf("bots.create 参数不符: %+v", call)
	}

	code, out, errOut = run(t, "--socket", env.sock, "send", "work", "hello bot")
	if code != 0 {
		t.Fatalf("send 失败: %s", errOut)
	}
	var first sendResult
	if err := json.Unmarshal([]byte(out), &first); err != nil || first.Message.ID == "" || !first.Delivered {
		t.Fatalf("send 结果应含 message.id 与 delivered=true: %s", out)
	}
	call, _ = env.daemon.LastCall("messages.sendToBot")
	if call.Params["botId"] != "work" || call.Params["text"] != "hello bot" {
		t.Fatalf("messages.sendToBot 参数不符: %+v", call.Params)
	}

	code, out, _ = run(t, "--socket", env.sock, "send", "work", "second msg")
	if code != 0 {
		t.Fatalf("第二次 send 失败")
	}
	var second sendResult
	_ = json.Unmarshal([]byte(out), &second)

	code, out, errOut = run(t, "--socket", env.sock, "messages", "work", "--limit", "1")
	if code != 0 {
		t.Fatalf("messages 失败: %s", errOut)
	}
	if !strings.Contains(out, "second msg") || strings.Contains(out, "hello bot") {
		t.Fatalf("省略 after 应取尾部 limit 条: %s", out)
	}
	call, _ = env.daemon.LastCall("messages.list")
	if call.Params["botId"] != "work" || call.Params["limit"] != float64(1) {
		t.Fatalf("messages.list 参数不符: %+v", call.Params)
	}

	// 用 ODELA_SOCKET 环境变量替代 --socket。
	t.Setenv("ODELA_SOCKET", env.sock)
	code, out, errOut = run(t, "messages", "work", "--after", first.Message.ID, "--limit", "2")
	if code != 0 {
		t.Fatalf("messages --after 失败: %s", errOut)
	}
	if !strings.Contains(out, "second msg") || strings.Contains(out, "hello bot") {
		t.Fatalf("after 游标语义不符: %s", out)
	}
	call, _ = env.daemon.LastCall("messages.list")
	if call.Params["after"] != first.Message.ID || call.Params["limit"] != float64(2) {
		t.Fatalf("messages.list after/limit 参数不符: %+v", call.Params)
	}

	code, out, _ = run(t, "messages", "work", "--after", "m_000000000000")
	if code != 0 || !strings.Contains(out, `"messages": []`) {
		t.Fatalf("after 游标不存在应返回空数组: code=%d out=%s", code, out)
	}

	code, out, _ = run(t, "bots", "new")
	if code != 0 {
		t.Fatalf("bots new 无参数失败")
	}
	call, _ = env.daemon.LastCall("bots.create")
	if _, hasName := call.Params["name"]; hasName {
		t.Fatalf("缺省 name 不应传 name 字段: %+v", call.Params)
	}

	code, out, _ = run(t, "bots", "rm", "work")
	if code != 0 {
		t.Fatalf("bots rm 失败: code=%d out=%s", code, out)
	}
	deleted := parseJSON(t, out)
	if deleted["deleted"] != true || deleted["id"] != "bot-1" {
		t.Fatalf("bots.delete 结果应为 deleted/id(真实 id): %s", out)
	}
	call, _ = env.daemon.LastCall("bots.delete")
	if call.Params["id"] != "work" {
		t.Fatalf("bots.delete 参数不符: %+v", call.Params)
	}
}

func TestConfigSuggestAndVersion(t *testing.T) {
	env := startEnv(t)
	t.Setenv("ODELA_SOCKET", env.sock)

	code, out, errOut := run(t, "config")
	if code != 0 {
		t.Fatalf("config 失败: %s", errOut)
	}
	cfg := parseJSON(t, out)
	if cfg["default_agent"] != "pi" || cfg["workspace_root"] == "" || cfg["data_dir"] == "" {
		t.Fatalf("config.get 字段应对齐契约 default_agent/workspace_root/data_dir: %s", out)
	}

	code, out, errOut = run(t, "bots", "suggest", "--color", "#ff0000")
	if code != 0 {
		t.Fatalf("bots suggest 失败: %s", errOut)
	}
	suggest := parseJSON(t, out)
	if suggest["color"] != "#ff0000" {
		t.Fatalf("bots.suggest 应回传指定 color: %s", out)
	}
	if name, _ := suggest["name"].(string); name == "" || !strings.Contains(suggest["workspace"].(string), name) {
		t.Fatalf("bots.suggest 应含 name 与对应 workspace: %s", out)
	}
	call, _ := env.daemon.LastCall("bots.suggest")
	if call.Params["color"] != "#ff0000" {
		t.Fatalf("bots.suggest 参数不符: %+v", call.Params)
	}

	code, out, _ = run(t, "bots", "suggest")
	if code != 0 {
		t.Fatalf("bots suggest 无参数失败")
	}
	suggest = parseJSON(t, out)
	if suggest["color"] == "" || suggest["name"] == "" {
		t.Fatalf("bots.suggest 默认结果缺字段: %s", out)
	}
	call, _ = env.daemon.LastCall("bots.suggest")
	if _, hasColor := call.Params["color"]; hasColor {
		t.Fatalf("未传 --color 不应带 color 参数: %+v", call.Params)
	}

	code, out, _ = run(t, "--version")
	if code != 0 || !strings.Contains(out, "dev") {
		t.Fatalf("--version 应输出默认版本 dev: code=%d out=%q", code, out)
	}
}

func TestSendToBotNotDeliveredIsVisible(t *testing.T) {
	env := startEnv(t)
	t.Setenv("ODELA_SOCKET", env.sock)
	run(t, "bots", "new", "--name", "work")
	env.daemon.SetFailSendToBot(true)

	code, out, errOut := run(t, "send", "work", "hello")
	if code != 0 || errOut != "" {
		t.Fatalf("hc 发送失败不应是 RPC 错误: code=%d stderr=%q", code, errOut)
	}
	var result sendResult
	if err := json.Unmarshal([]byte(out), &result); err != nil {
		t.Fatalf("send 输出非法: %v\n%s", err, out)
	}
	if result.Delivered || result.Notice == nil {
		t.Fatalf("delivered=false 时应带 notice: %s", out)
	}
}

func TestUsageAndDaemonErrors(t *testing.T) {
	env := startEnv(t)
	t.Setenv("ODELA_SOCKET", env.sock)
	cases := []struct {
		args []string
		code int
	}{
		{[]string{"--socket", env.sock, "send", "work"}, 2},
		{[]string{"--socket", env.sock, "messages"}, 2},
		{[]string{"--socket", env.sock, "messages", "work", "--limit", "0"}, 2},
		{[]string{"--socket", env.sock, "messages", "work", "--limit", "1001"}, 1},
		{[]string{"--socket", env.sock, "bots"}, 2},
		{[]string{"--socket", env.sock, "bots", "unknown"}, 2},
		{[]string{"--socket", env.sock, "bots", "suggest", "--color"}, 2},
		{[]string{"--socket", env.sock, "config", "extra"}, 2},
		{[]string{"--socket", env.sock, "nope"}, 2},
		{[]string{"--socket", env.sock, "bots", "rm", "missing"}, 1},
		{[]string{"--socket"}, 2},
		{[]string{"--data-dir"}, 2},
	}
	for _, tc := range cases {
		code, _, _ := run(t, tc.args...)
		if code != tc.code {
			t.Fatalf("args=%v 期望退出码 %d，得到 %d", tc.args, tc.code, code)
		}
	}

	code, _, errOut := run(t, "--socket", env.sock, "bots", "rm", "missing")
	if code != 1 || !strings.Contains(errOut, "bot not found") || !strings.Contains(errOut, "-32001") {
		t.Fatalf("daemon 错误应打到 stderr: code=%d stderr=%q", code, errOut)
	}

	code, out, _ := run(t, "--help")
	if code != 0 || !strings.Contains(out, "用法:") || !strings.Contains(out, "mcp") || !strings.Contains(out, "--version") {
		t.Fatalf("--help 失败: code=%d out=%q", code, out)
	}
}
