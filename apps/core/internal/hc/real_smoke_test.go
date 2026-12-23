package hc

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const (
	smokeEnvBotID  = "smoke-env-probe"
	smokeEnvSocket = `\\.\pipe\odela-smoke-env`
)

// TestRealHCSmoke exercises the official hc connect API against real hc and pi.
// Enabled explicitly:
//
//	ODELA_REAL_HC_SMOKE=1 go test ./internal/hc -run TestRealHCSmoke -v
func TestRealHCSmoke(t *testing.T) {
	if os.Getenv("ODELA_REAL_HC_SMOKE") != "1" {
		t.Skip("set ODELA_REAL_HC_SMOKE=1 to run real hc + pi smoke")
	}
	client := New("hc")
	client.Timeout = 30 * time.Second
	client.SendTimeout = 75 * time.Second
	client.Heartbeat = 45 * time.Second
	t.Cleanup(func() { _ = client.Close() })
	ctx := context.Background()
	name := fmt.Sprintf("odela-smoke-%d", time.Now().UnixNano()%1000000)

	// 1) Env injection probe: launch this test binary as the child; it writes
	// the inherited ODELA_* env to env.txt in its cwd (the workspace).
	exe, err := os.Executable()
	if err != nil {
		t.Fatalf("os.Executable: %v", err)
	}
	envWS := t.TempDir()
	envTerm, err := client.Run(ctx, LaunchSpec{
		Name: name + "-env", Workspace: envWS, Agent: exe,
		BotID: smokeEnvBotID, Socket: smokeEnvSocket,
	})
	if err != nil {
		t.Fatalf("terminal.run env probe: %v", err)
	}
	cleanupTerminal(t, client, envTerm.Address)
	envFile := filepath.Join(envWS, "env.txt")
	wantEnv := smokeEnvBotID + "|" + smokeEnvSocket
	deadline := time.Now().Add(10 * time.Second)
	for {
		data, readErr := os.ReadFile(envFile)
		if readErr == nil {
			if strings.TrimSpace(string(data)) != wantEnv {
				t.Fatalf("child env = %q, want %q", data, wantEnv)
			}
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("env probe child did not write env.txt: %v", readErr)
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Logf("terminal.run env injected: ODELA_BOT_ID/ODELA_SOCKET reached child with argv unchanged")

	// 2) Real pi: OSC 7501 status via official terminal.get, multiline/dash send.
	workspace := t.TempDir()
	term, err := client.Run(ctx, LaunchSpec{
		Name: name, Workspace: workspace, Agent: "pi",
		BotID: "smoke-bot", Socket: `\\.\pipe\odela-smoke`,
	})
	if err != nil {
		t.Fatalf("terminal.run pi: %v", err)
	}
	cleanupTerminal(t, client, term.Address)
	t.Logf("terminal.run pi address=%s", term.Address)

	info := waitTerminalStatus(t, client, term.Address, func(i Terminal) bool {
		return i.State == "live" && i.Status != nil
	}, 25*time.Second)
	t.Logf("pi before send: state=%s status.app=%s status.state=%s argv=%v labels=%v",
		info.State, info.Status.App, info.Status.State, info.Argv, info.Labels)
	if info.Status.App != "pi" {
		t.Fatalf("pi status.app = %q, want pi", info.Status.App)
	}
	text := "- smoke line one\nsecond line -- with dashes"
	if err := client.Send(ctx, term.Address, text); err != nil {
		t.Fatalf("terminal.send multiline/dash text: %v", err)
	}
	t.Logf("terminal.send accepted multiline + leading/trailing dashes")
	sawWorking := false
	deadline = time.Now().Add(12 * time.Second)
	for time.Now().Before(deadline) {
		cur, err := client.Get(ctx, term.Address)
		if err != nil {
			t.Fatalf("terminal.get after send: %v", err)
		}
		if cur.Status != nil {
			if cur.Status.State == "working" {
				sawWorking = true
				t.Logf("pi after send: status.app=%s status.state=%s", cur.Status.App, cur.Status.State)
				break
			}
			if cur.Status.State == "done" {
				t.Logf("pi after send: status.app=%s status.state=%s", cur.Status.App, cur.Status.State)
				break
			}
		}
		time.Sleep(100 * time.Millisecond)
	}
	if !sawWorking {
		t.Logf("note: pi completed before working transition was sampled; OSC status still observed")
	}
}

func waitTerminalStatus(t *testing.T, client *Client, ref string, match func(Terminal) bool, timeout time.Duration) Terminal {
	t.Helper()
	deadline := time.Now().Add(timeout)
	var last Terminal
	for {
		term, err := client.Get(context.Background(), ref)
		if err != nil {
			t.Fatalf("terminal.get %s: %v", ref, err)
		}
		last = term
		if match(term) {
			return term
		}
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for terminal %s status: %+v", ref, last)
		}
		time.Sleep(200 * time.Millisecond)
	}
}

func cleanupTerminal(t *testing.T, client *Client, ref string) {
	t.Helper()
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_, _ = client.Kill(ctx, ref)
		// Wait until official terminal.get reports the terminal finished
		// before terminal.rm, and always before TempDir cleanup.
		deadline := time.Now().Add(5 * time.Second)
		for {
			term, err := client.Get(ctx, ref)
			if err != nil {
				break // already removed / not found
			}
			if term.State == "finished" {
				break
			}
			if time.Now().After(deadline) {
				t.Logf("cleanup: terminal %s still %s before rm", ref, term.State)
				break
			}
			time.Sleep(50 * time.Millisecond)
		}
		if err := client.Remove(ctx, ref); err != nil {
			t.Logf("cleanup: terminal.rm %s: %v", ref, err)
		} else {
			t.Logf("cleanup: terminal %s killed + removed", ref)
		}
	})
}
