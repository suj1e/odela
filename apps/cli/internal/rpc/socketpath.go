// Package rpc 是 CLI/MCP 到 odela daemon 的本地 socket JSON-RPC 客户端。
package rpc

import (
	"os"
	"path/filepath"
	"runtime"
)

const (
	defaultWindowsPipe = `\\.\pipe\odela`
	socketFileName     = "odela.sock"
	homeDirName        = ".odela"
)

// ResolveHome 返回 odela 数据目录：--data-dir > ODELA_HOME > ~/.odela。
func ResolveHome(flagDataDir string) (string, error) {
	if flagDataDir != "" {
		return flagDataDir, nil
	}
	if dir := os.Getenv("ODELA_HOME"); dir != "" {
		return dir, nil
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(home, homeDirName), nil
}

// DefaultSocket 返回默认 socket 地址：Unix 为 <dataDir>/odela.sock，Windows 为 named pipe。
func DefaultSocket(dataDir string) string {
	if runtime.GOOS == "windows" {
		return defaultWindowsPipe
	}
	return filepath.Join(dataDir, socketFileName)
}

// ResolveSocket 按 --socket > ODELA_SOCKET > 默认值 解析 daemon 地址。
func ResolveSocket(flagSocket, flagDataDir string) (string, error) {
	if flagSocket != "" {
		return flagSocket, nil
	}
	if env := os.Getenv("ODELA_SOCKET"); env != "" {
		return env, nil
	}
	dataDir, err := ResolveHome(flagDataDir)
	if err != nil {
		return "", err
	}
	return DefaultSocket(dataDir), nil
}
