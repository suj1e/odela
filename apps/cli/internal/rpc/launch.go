package rpc

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

const (
	daemonBinaryName = "odelad"
	daemonReadyWait  = 5 * time.Second
	daemonPollPeriod = 100 * time.Millisecond
)

func executableName() string {
	if runtime.GOOS == "windows" {
		return daemonBinaryName + ".exe"
	}
	return daemonBinaryName
}

// findDaemonBinary 先找 odela 同目录的 odelad，再查 PATH。
func findDaemonBinary() (string, error) {
	name := executableName()
	if exe, err := os.Executable(); err == nil {
		candidate := filepath.Join(filepath.Dir(exe), name)
		if info, statErr := os.Stat(candidate); statErr == nil && !info.IsDir() {
			return candidate, nil
		}
	}
	if found, err := exec.LookPath(daemonBinaryName); err == nil {
		return found, nil
	}
	return "", fmt.Errorf("未找到 odelad 可执行文件（已查 PATH 与 odela 同目录）；请先运行 `odelad serve` 启动 daemon")
}

// daemonArgs 显式传 flag，避免父进程遗留环境变量影响子 daemon 的 socket/数据目录。
func daemonArgs(socketPath, dataDir string) []string {
	args := []string{"serve", "--socket", socketPath}
	if dataDir != "" {
		args = append(args, "--data-dir", dataDir)
	}
	return args
}

// withEnv 返回替换指定键后的环境变量副本，避免 append(os.Environ(), ...) 留下旧值。
func withEnv(base []string, overrides map[string]string) []string {
	out := make([]string, 0, len(base)+len(overrides))
	for _, entry := range base {
		key, _, _ := strings.Cut(entry, "=")
		if _, replaced := overrides[key]; replaced {
			continue
		}
		out = append(out, entry)
	}
	for key, value := range overrides {
		out = append(out, key+"="+value)
	}
	return out
}

func launchDaemon(_ context.Context, socketPath, dataDir string) error {
	binary, err := findDaemonBinary()
	if err != nil {
		return err
	}
	cmd := exec.Command(binary, daemonArgs(socketPath, dataDir)...)
	hideWindow(cmd)
	overrides := map[string]string{"ODELA_SOCKET": socketPath}
	if dataDir != "" {
		overrides["ODELA_HOME"] = dataDir
	}
	cmd.Env = withEnv(os.Environ(), overrides)
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("拉起 odelad 失败: %w；请手动运行 `odelad serve`", err)
	}
	// 让子进程独立于本次 CLI 调用继续运行。
	_ = cmd.Process.Release()
	return nil
}

func waitForDaemon(ctx context.Context, socketPath string) error {
	deadline := time.Now().Add(daemonReadyWait)
	ticker := time.NewTicker(daemonPollPeriod)
	defer ticker.Stop()
	for {
		conn, _, err := dialSocket(ctx, socketPath)
		if err == nil {
			_ = conn.Close()
			return nil
		}
		if time.Now().After(deadline) {
			return fmt.Errorf("已拉起 odelad，但 %s 内无法连接 socket %s；请检查 daemon 日志或手动运行 `odelad serve`", daemonReadyWait, socketPath)
		}
		select {
		case <-ctx.Done():
			if errors.Is(ctx.Err(), context.DeadlineExceeded) {
				return fmt.Errorf("等待 odela daemon 就绪超时（%s）", socketPath)
			}
			return ctx.Err()
		case <-ticker.C:
		}
	}
}
