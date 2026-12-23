package rpc

import (
	"reflect"
	"strings"
	"testing"
)

func TestDaemonArgsExplicitFlags(t *testing.T) {
	got := daemonArgs("/run/odela.sock", "/home/me/.odela")
	want := []string{"serve", "--socket", "/run/odela.sock", "--data-dir", "/home/me/.odela"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("daemonArgs = %v, want %v", got, want)
	}
	if got := daemonArgs("/run/odela.sock", ""); len(got) != 3 {
		t.Fatalf("dataDir 为空时不应传 --data-dir: %v", got)
	}
}

func TestWithEnvReplacesExistingOverrides(t *testing.T) {
	base := []string{
		"PATH=/bin",
		"ODELA_SOCKET=/old.sock",
		"ODELA_HOME=/old-home",
		"ODELA_SOCKET=/duplicate.sock",
		"FOO=bar",
	}
	env := withEnv(base, map[string]string{
		"ODELA_SOCKET": "/new.sock",
		"ODELA_HOME":   "/new-home",
	})
	joined := strings.Join(env, "\n")
	if strings.Contains(joined, "/old.sock") || strings.Contains(joined, "/duplicate.sock") || strings.Contains(joined, "/old-home") {
		t.Fatalf("旧的环境变量值应被过滤: %v", env)
	}
	counts := map[string]int{}
	for _, entry := range env {
		key, value, _ := strings.Cut(entry, "=")
		counts[key]++
		if key == "ODELA_SOCKET" && value != "/new.sock" {
			t.Fatalf("ODELA_SOCKET 应替换为新值: %v", env)
		}
		if key == "ODELA_HOME" && value != "/new-home" {
			t.Fatalf("ODELA_HOME 应替换为新值: %v", env)
		}
	}
	if counts["ODELA_SOCKET"] != 1 || counts["ODELA_HOME"] != 1 {
		t.Fatalf("覆盖键应各只出现一次: %v", env)
	}
	if counts["PATH"] != 1 || counts["FOO"] != 1 {
		t.Fatalf("其他环境变量应保留: %v", env)
	}
}
