package service

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/fakehc"
	"github.com/suj1e/odela/apps/core/internal/hc"
	"github.com/suj1e/odela/apps/core/internal/model"
	"github.com/suj1e/odela/apps/core/internal/store"
)

func TestInitCreatesOdelaDefaultAndRelaunchesDeadTerminal(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	if err := h.svc.Init(ctx); err != nil {
		t.Fatalf("Init: %v", err)
	}
	meta, err := h.store.GetMeta(model.DefaultBotID)
	if err != nil {
		t.Fatalf("GetMeta: %v", err)
	}
	if meta.ID != "odela" || meta.Name != "odela" || meta.Color != DefaultColor || meta.Agent != "pi" {
		t.Fatalf("default meta = %+v", meta)
	}
	if meta.Workspace != filepath.Join(h.wsRoot, "odela") || meta.TerminalRef == "" {
		t.Fatalf("default workspace/ref = %+v", meta)
	}
	st := h.fakeState(t)
	term := st.Terminals[meta.TerminalRef]
	if term == nil {
		t.Fatalf("no fake terminal for %s: %+v", meta.TerminalRef, st.Terminals)
	}
	if len(term.Argv) != 1 || term.Argv[0] != "pi" {
		t.Fatalf("terminal argv = %#v, want [pi]", term.Argv)
	}
	if len(term.Env) != 2 || term.Env["ODELA_BOT_ID"] != "odela" || term.Env["ODELA_SOCKET"] != h.svc.socketPath {
		t.Fatalf("terminal env = %#v", term.Env)
	}
	if term.Labels["odela"] != "managed" || term.Labels["odela.bot"] != "odela" {
		t.Fatalf("terminal labels = %#v", term.Labels)
	}
	if !term.NoParent || !term.OutliveParent || !term.NoNotify {
		t.Fatalf("terminal isolation flags = no_parent:%v outlive:%v no_notify:%v", term.NoParent, term.OutliveParent, term.NoNotify)
	}
	oldRef := meta.TerminalRef
	meta.Color = "#123456"
	if err := h.store.SaveMeta(meta); err != nil {
		t.Fatal(err)
	}
	h.updateFake(t, func(st *fakehc.State) {
		st.Terminals[oldRef].State = "finished"
		st.Terminals[oldRef].Status = ""
	})
	if err := h.svc.Init(ctx); err != nil {
		t.Fatalf("second Init: %v", err)
	}
	metas, err := h.store.ListMeta()
	if err != nil || len(metas) != 1 {
		t.Fatalf("metas after second Init = %+v, %v", metas, err)
	}
	if metas[0].Color != "#123456" || metas[0].TerminalRef == oldRef || metas[0].TerminalRef == "" {
		t.Fatalf("reconcile meta = %+v (old ref %s)", metas[0], oldRef)
	}
	after := h.fakeState(t)
	if after.Terminals[metas[0].TerminalRef] == nil || after.Terminals[metas[0].TerminalRef].Name != "odela" {
		t.Fatalf("relaunched terminal missing: %+v", after.Terminals)
	}
}

func TestDeleteBotWorkspaceContainmentAndNameResolution(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	outside := filepath.Join(t.TempDir(), "outside")
	if err := os.MkdirAll(outside, 0o755); err != nil {
		t.Fatal(err)
	}
	marker := filepath.Join(outside, "keep.txt")
	if err := os.WriteFile(marker, []byte("keep"), 0o644); err != nil {
		t.Fatal(err)
	}
	bad := model.BotMeta{
		ID: "b_bad", Name: "bad", Color: "#3ecf9a", Workspace: outside, Agent: "pi", CreatedAt: "2026-01-01T00:00:00.000Z",
	}
	if err := h.store.SaveMeta(bad); err != nil {
		t.Fatal(err)
	}
	sub := h.hub.Subscribe()
	defer sub.Close()
	res, err := h.svc.DeleteBot(ctx, "bad")
	if err != nil || !res.Deleted || res.ID != "b_bad" {
		t.Fatalf("DeleteBot bad = %+v, %v", res, err)
	}
	if _, err := os.Stat(marker); err != nil {
		t.Fatalf("outside workspace modified/deleted: %v", err)
	}
	if _, err := h.store.GetMeta("b_bad"); err != store.ErrNotFound {
		t.Fatalf("bad record still present: %v", err)
	}
	select {
	case ev := <-sub.C:
		if ev.Type != model.EventBotDeleted || ev.BotID != "b_bad" {
			t.Fatalf("delete event = %+v", ev)
		}
	case <-time.After(time.Second):
		t.Fatal("missing bot.deleted event")
	}
	good := h.seedBot(t, "b_good", "good", "")
	res, err = h.svc.DeleteBot(ctx, "good")
	if err != nil || !res.Deleted || res.ID != "b_good" {
		t.Fatalf("DeleteBot by name = %+v, %v", res, err)
	}
	if _, err := os.Stat(good.Workspace); !os.IsNotExist(err) {
		t.Fatalf("inside workspace not removed: %v", err)
	}
}

func TestSlowHCIsolationAndTimeoutNotice(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	h.seedBot(t, "b_a", "alpha", "tA")
	h.seedBot(t, "b_b", "beta", "tB")
	h.seedTerminal(t, "tA", "alpha", "idle")
	h.seedTerminal(t, "tB", "beta", "idle")
	t.Setenv("ODELA_FAKE_HC_SLEEP_REF", "tA")

	type outcome struct {
		res model.SendToBotResult
		err error
	}
	slow := make(chan outcome, 1)
	go func() {
		res, err := h.svc.SendToBot(ctx, "alpha", "slow message", nil)
		slow <- outcome{res: res, err: err}
	}()
	waitFakeCall(t, h, func(st *fakehc.State) bool {
		for _, c := range st.Calls {
			if c.Method == "terminal.send" && c.Text == "slow message" {
				return true
			}
		}
		return false
	})
	start := time.Now()
	fast, err := h.svc.SendToBot(ctx, "beta", "fast message", nil)
	elapsed := time.Since(start)
	if err != nil || !fast.Delivered {
		t.Fatalf("fast bot send = %+v notice=%+v, %v", fast, fast.Notice, err)
	}
	if elapsed > 250*time.Millisecond {
		t.Fatalf("bot B blocked %v by slow hc send on bot A", elapsed)
	}
	if out := <-slow; out.err != nil || !out.res.Delivered {
		t.Fatalf("slow send = %+v, %v", out.res, out.err)
	}

	h.hc.SendTimeout = 80 * time.Millisecond
	start = time.Now()
	res, err := h.svc.SendToBot(ctx, "alpha", "times out", nil)
	if err != nil {
		t.Fatalf("timed out SendToBot returned RPC error: %v", err)
	}
	if time.Since(start) > time.Second {
		t.Fatalf("timeout took %v", time.Since(start))
	}
	if res.Delivered || res.Notice == nil || res.Notice.Role != model.RoleSystem || !strings.Contains(res.Notice.Text, "发送失败") {
		t.Fatalf("timeout result = %+v", res)
	}
	after, err := h.svc.SendToBot(ctx, "beta", "after timeout", nil)
	if err != nil || !after.Delivered {
		t.Fatalf("send after timeout = %+v, %v", after, err)
	}
}

func waitFakeCall(t *testing.T, h *serviceHarness, match func(*fakehc.State) bool) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for {
		st := h.fakeState(t)
		if match(&st) {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("timed out waiting for fake hc call; calls=%+v", st.Calls)
		}
		time.Sleep(10 * time.Millisecond)
	}
}

func TestStatusFromOfficialHCEventsAndSnapshot(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	h.seedBot(t, "b_a", "alpha", "tA")
	sub := h.hub.Subscribe()
	defer sub.Close()

	nextEvent := func() model.Event {
		t.Helper()
		select {
		case ev := <-sub.C:
			return ev
		case <-time.After(time.Second):
			t.Fatal("timed out waiting for bot.status event")
			return model.Event{}
		}
	}
	expectStatus := func(ev model.Event, want string, reason string) {
		t.Helper()
		if ev.Type != model.EventBotStatus || ev.BotID != "b_a" {
			t.Fatalf("event = %+v", ev)
		}
		got := "null"
		if ev.Status != nil {
			got = string(*ev.Status)
		}
		if got != want || ev.Reason != reason {
			t.Fatalf("status = %s reason=%q, want %s reason=%q", got, ev.Reason, want, reason)
		}
	}

	h.svc.OnHCSnapshot([]hc.Terminal{{Address: "tA", State: "live", Status: &hc.Status{App: "pi", State: "working"}}})
	expectStatus(nextEvent(), "working", "")
	// Same snapshot again must not publish a duplicate status event.
	h.svc.OnHCSnapshot([]hc.Terminal{{Address: "tA", State: "live", Status: &hc.Status{State: "working"}}})
	select {
	case ev := <-sub.C:
		t.Fatalf("duplicate status event: %+v", ev)
	case <-time.After(30 * time.Millisecond):
	}

	h.svc.OnHCEvent(hc.Event{Type: "status", Terminal: "tA", Data: json.RawMessage(`{"status":{"state":"blocked"}}`)})
	expectStatus(nextEvent(), "blocked", "")
	h.svc.OnHCEvent(hc.Event{Type: "status", Terminal: "tA", Data: json.RawMessage(`{"status":{"state":"done"}}`)})
	expectStatus(nextEvent(), "done", "")
	h.svc.OnHCEvent(hc.Event{Type: "status", Terminal: "tA", Data: json.RawMessage(`{"status":null}`)})
	expectStatus(nextEvent(), "null", "no_status")
	h.svc.OnHCEvent(hc.Event{Type: "finished", Terminal: "tA"})
	expectStatus(nextEvent(), "null", "terminal_missing")
	h.svc.OnHCSnapshot(nil)
	select {
	case ev := <-sub.C:
		t.Fatalf("duplicate terminal_missing event: %+v", ev)
	case <-time.After(30 * time.Millisecond):
	}

	var list model.ListBotsResult
	list, err := h.svc.ListBots(ctx)
	if err != nil || len(list.Bots) != 1 || list.Bots[0].Status != nil {
		t.Fatalf("bots.list = %+v, %v", list, err)
	}
	fakeAfter := h.fakeState(t)
	if len(fakeAfter.Calls) != 0 {
		t.Fatalf("status cache/list unexpectedly called hc: %+v", fakeAfter.Calls)
	}
}
