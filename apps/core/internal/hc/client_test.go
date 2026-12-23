package hc

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/fakehc"
)

func newTestClient(t *testing.T) (*Client, string) {
	t.Helper()
	exe, err := os.Executable()
	if err != nil {
		t.Fatalf("os.Executable: %v", err)
	}
	statePath := filepath.Join(t.TempDir(), "fake-hc.json")
	t.Setenv("ODELA_FAKE_HC", "1")
	t.Setenv("ODELA_FAKE_HC_STATE", statePath)
	c := New(exe)
	c.Timeout = 2 * time.Second
	c.SendTimeout = 2 * time.Second
	c.RequestBackoff = 20 * time.Millisecond
	c.EventBackoff = 20 * time.Millisecond
	c.Heartbeat = 300 * time.Millisecond
	t.Cleanup(func() { _ = c.Close() })
	return c, statePath
}

func readFake(t *testing.T, statePath string) fakehc.State {
	t.Helper()
	st, err := fakehc.ReadState(statePath)
	if err != nil {
		t.Fatalf("ReadState: %v", err)
	}
	return st
}

func updateFake(t *testing.T, statePath string, fn func(*fakehc.State)) {
	t.Helper()
	if err := fakehc.WithState(statePath, func(st *fakehc.State) error {
		fn(st)
		return nil
	}); err != nil {
		t.Fatalf("update fake state: %v", err)
	}
}

func TestRunParamsProtocolMethodsAndPersistentConnection(t *testing.T) {
	c, statePath := newTestClient(t)
	ctx := context.Background()
	socketPath := `\\.\pipe\odela-test-sock`
	term, err := c.Run(ctx, LaunchSpec{
		Name: "alpha", Workspace: t.TempDir(), Agent: "pi", BotID: "b_alpha", Socket: socketPath,
	})
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if term.Address != "t1" {
		t.Fatalf("address = %q", term.Address)
	}
	st := readFake(t, statePath)
	ft := st.Terminals["t1"]
	if ft == nil {
		t.Fatalf("fake terminal missing: %+v", st.Terminals)
	}
	if len(ft.Argv) != 1 || ft.Argv[0] != "pi" {
		t.Fatalf("argv = %#v, want [pi]", ft.Argv)
	}
	if len(ft.Env) != 2 || ft.Env["ODELA_BOT_ID"] != "b_alpha" || ft.Env["ODELA_SOCKET"] != socketPath {
		t.Fatalf("env = %#v", ft.Env)
	}
	if len(ft.Labels) != 2 || ft.Labels["odela"] != "managed" || ft.Labels["odela.bot"] != "b_alpha" {
		t.Fatalf("labels = %#v", ft.Labels)
	}
	if !ft.NoParent || !ft.OutliveParent || !ft.NoNotify {
		t.Fatalf("flags = no_parent:%v outlive:%v no_notify:%v", ft.NoParent, ft.OutliveParent, ft.NoNotify)
	}

	got, err := c.Get(ctx, "t1")
	if err != nil || got.Name != "alpha" || got.State != "live" {
		t.Fatalf("Get = %+v, %v", got, err)
	}
	if _, err := c.Get(ctx, "missing"); !IsKind(err, "not_found") {
		t.Fatalf("Get missing err = %v, want kind not_found", err)
	}
	list, err := c.List(ctx, ListFilter{Labels: ManagedFilterLabels()})
	if err != nil || len(list) != 1 || list[0].Address != "t1" {
		t.Fatalf("List = %+v, %v", list, err)
	}
	if err := c.Send(ctx, "t1", "- multi\nline text"); err != nil {
		t.Fatalf("Send: %v", err)
	}
	st = readFake(t, statePath)
	if len(st.Terminals["t1"].Sent) != 1 || st.Terminals["t1"].Sent[0] != "- multi\nline text" {
		t.Fatalf("Sent = %#v", st.Terminals["t1"].Sent)
	}
	updateFake(t, statePath, func(st *fakehc.State) { st.Terminals["t1"].Status = "blocked" })
	err = c.Send(ctx, "t1", "blocked")
	var apiErr *Error
	if !errors.As(err, &apiErr) || apiErr.Code != -32000 || apiErr.Kind != "blocked" {
		t.Fatalf("blocked Send err = %#v", err)
	}
	if _, err := c.Kill(ctx, "t1"); err != nil {
		t.Fatalf("Kill: %v", err)
	}
	if err := c.Remove(ctx, "t1"); err != nil {
		t.Fatalf("Remove: %v", err)
	}
	if err := c.Remove(ctx, "t1"); !IsKind(err, "not_found") {
		t.Fatalf("Remove missing err = %v", err)
	}
	st = readFake(t, statePath)
	if st.ConnectCount != 1 {
		t.Fatalf("unary calls forked %d hc connect processes, want 1 persistent", st.ConnectCount)
	}
	_ = c.Close()
	if _, err := c.Get(ctx, "t1"); err == nil || !strings.Contains(err.Error(), "closed") {
		t.Fatalf("Get after Close err = %v", err)
	}
}

func TestConcurrentRequestsIDAssociation(t *testing.T) {
	t.Setenv("ODELA_FAKE_HC_SLEEP_REF", "t1")
	c, statePath := newTestClient(t)
	ctx := context.Background()
	if _, err := c.Run(ctx, LaunchSpec{Name: "a", Workspace: t.TempDir(), Agent: "pi", BotID: "b_a", Socket: "sock"}); err != nil {
		t.Fatalf("Run: %v", err)
	}
	slowDone := make(chan error, 1)
	go func() { slowDone <- c.Send(ctx, "t1", "slow request") }()
	deadline := time.Now().Add(2 * time.Second)
	for {
		st := readFake(t, statePath)
		found := false
		for _, call := range st.Calls {
			if call.Method == "terminal.send" && call.Text == "slow request" {
				found = true
			}
		}
		if found {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("slow send request not observed by fake hc")
		}
		time.Sleep(10 * time.Millisecond)
	}
	start := time.Now()
	got, err := c.Get(ctx, "t1")
	if err != nil || got.Address != "t1" {
		t.Fatalf("concurrent Get = %+v, %v", got, err)
	}
	if elapsed := time.Since(start); elapsed > 250*time.Millisecond {
		t.Fatalf("Get waited %v behind slow Send: ids not associated concurrently", elapsed)
	}
	if err := <-slowDone; err != nil {
		t.Fatalf("slow Send: %v", err)
	}
	if st := readFake(t, statePath); st.ConnectCount != 1 {
		t.Fatalf("concurrent requests used %d processes, want 1", st.ConnectCount)
	}
}

func TestRequestTimeoutChildExitReconnectAndStderrTail(t *testing.T) {
	t.Setenv("ODELA_FAKE_HC_SLEEP_REF", "t1")
	c, statePath := newTestClient(t)
	c.SendTimeout = 80 * time.Millisecond
	ctx := context.Background()
	if _, err := c.Run(ctx, LaunchSpec{Name: "a", Workspace: t.TempDir(), Agent: "pi", BotID: "b_a", Socket: "sock"}); err != nil {
		t.Fatalf("Run: %v", err)
	}
	start := time.Now()
	err := c.Send(ctx, "t1", "times out")
	if err == nil || !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("Send timeout err = %v", err)
	}
	if elapsed := time.Since(start); elapsed > 500*time.Millisecond {
		t.Fatalf("send timeout took %v", elapsed)
	}
	time.Sleep(450 * time.Millisecond) // let fake finish its delayed response
	if _, err := c.Get(ctx, "t1"); err != nil {
		t.Fatalf("Get after timeout on same connection: %v", err)
	}
	st := readFake(t, statePath)
	if st.ConnectCount != 1 {
		t.Fatalf("timeout respawned connection: count=%d", st.ConnectCount)
	}

	updateFake(t, statePath, func(st *fakehc.State) { st.DropRequestConn = 1 })
	if _, err := c.Get(ctx, "t1"); err == nil {
		t.Fatal("child exit should fail pending request")
	}
	if _, err := c.Get(ctx, "t1"); err != nil {
		t.Fatalf("request after reconnect: %v", err)
	}
	st = readFake(t, statePath)
	if st.ConnectCount != 2 {
		t.Fatalf("reconnect count = %d, want 2", st.ConnectCount)
	}

	defaults := New("hc")
	if defaults.SendTimeout != 0 || defaults.timeoutFor(MethodTerminalSend) < 75*time.Second {
		t.Fatalf("default send timeout = %s, want >=75s", defaults.timeoutFor(MethodTerminalSend))
	}

	tail := newTailBuffer(8)
	_, _ = tail.Write([]byte("0123456789abcdef"))
	if tail.String() != "89abcdef" {
		t.Fatalf("tail buffer = %q, want last 8 bytes", tail.String())
	}
}

func TestProtoParamsExplicitIsolationAndLabels(t *testing.T) {
	params, err := runParamsFor(LaunchSpec{Name: "alpha", Workspace: "/w", Agent: "pi", BotID: "b_1", Socket: "sock"})
	if err != nil {
		t.Fatal(err)
	}
	if len(params.Argv) != 1 || params.Argv[0] != "pi" || params.NoParent != true || params.OutliveParent != true || params.NoNotify != true {
		t.Fatalf("run params = %+v", params)
	}
	if len(params.Env) != 2 || len(params.Labels) != 2 {
		t.Fatalf("run env/labels = %#v / %#v", params.Env, params.Labels)
	}
}
