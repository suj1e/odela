package daemon_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/fakehc"
	"github.com/suj1e/odela/apps/core/internal/model"
)

func setOdelaTerminal(t *testing.T, f *fixture, mutate func(*fakehc.Terminal)) {
	t.Helper()
	f.update(t, func(st *fakehc.State) {
		for _, term := range st.Terminals {
			if term.Name == "odela" {
				mutate(term)
				return
			}
		}
		t.Fatalf("no odela terminal in fake state")
	})
}

func TestE2EStatusEventsReconnectAndReconcile(t *testing.T) {
	f := newFixture(t)
	d := f.start(t)
	rpc := newRPCClient(t, f.socketPath)
	defer rpc.close()
	var list model.ListBotsResult
	rpc.mustResult(t, "bots.list", nil, &list)
	oldRef := list.Bots[0].TerminalRef
	if oldRef == "" {
		t.Fatal("odela bot has no terminal ref")
	}
	es := subscribeEvents(t, f.socketPath)
	waitStatus := func(match func(wireEvent) bool) wireEvent {
		return es.waitFor(t, 3*time.Second, func(e wireEvent) bool {
			return e.Type == model.EventBotStatus && e.BotID == "odela" && match(e)
		})
	}

	setOdelaTerminal(t, f, func(term *fakehc.Terminal) { term.Status = "working" })
	t.Log("wait working")
	waitStatus(func(e wireEvent) bool { return statusText(e) == `"working"` })
	setOdelaTerminal(t, f, func(term *fakehc.Terminal) { term.Status = "blocked" })
	t.Log("wait blocked")
	waitStatus(func(e wireEvent) bool { return statusText(e) == `"blocked"` })
	setOdelaTerminal(t, f, func(term *fakehc.Terminal) { term.Status = "" })
	t.Log("wait no_status")
	waitStatus(func(e wireEvent) bool { return statusText(e) == "null" && e.Reason == "no_status" })
	setOdelaTerminal(t, f, func(term *fakehc.Terminal) {
		term.State = "finished"
		term.Status = ""
	})
	t.Log("wait terminal_missing")
	waitStatus(func(e wireEvent) bool { return statusText(e) == "null" && e.Reason == "terminal_missing" })

	// Missed notification forces resubscribe with a fresh snapshot.
	before := f.state(t)
	f.update(t, func(st *fakehc.State) {
		st.MissedPulse++
		for _, term := range st.Terminals {
			if term.Name == "odela" {
				term.State = "live"
				term.Status = "error"
			}
		}
	})
	t.Log("wait error")
	waitStatus(func(e wireEvent) bool { return statusText(e) == `"error"` })
	deadline := time.Now().Add(3 * time.Second)
	for {
		if st := f.state(t); st.SubscribeCount > before.SubscribeCount {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("watcher did not resubscribe after missed (count=%d)", f.state(t).SubscribeCount)
		}
		time.Sleep(20 * time.Millisecond)
	}

	// Watcher process exit -> reconnect and fresh snapshot.
	beforeDrop := f.state(t)
	f.update(t, func(st *fakehc.State) {
		st.DropWatchers++
		for _, term := range st.Terminals {
			if term.Name == "odela" {
				term.Status = "done"
			}
		}
	})
	t.Log("wait done")
	waitStatus(func(e wireEvent) bool { return statusText(e) == `"done"` })
	deadline = time.Now().Add(3 * time.Second)
	for {
		if st := f.state(t); st.SubscribeCount > beforeDrop.SubscribeCount {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("watcher did not resubscribe after drop (count=%d)", f.state(t).SubscribeCount)
		}
		time.Sleep(20 * time.Millisecond)
	}

	// Restart: finished terminal is not live -> old ref removed, new launched.
	d.stop(t)
	f.update(t, func(st *fakehc.State) {
		for _, term := range st.Terminals {
			if term.Name == "odela" {
				term.State = "finished"
				term.Status = ""
			}
		}
	})
	f.start(t)
	rpc2 := newRPCClient(t, f.socketPath)
	defer rpc2.close()
	var afterRestart model.ListBotsResult
	rpc2.mustResult(t, "bots.list", nil, &afterRestart)
	if len(afterRestart.Bots) != 1 {
		t.Fatalf("bots after restart = %+v", afterRestart.Bots)
	}
	newRef := afterRestart.Bots[0].TerminalRef
	if newRef == "" || newRef == oldRef {
		t.Fatalf("terminal not relaunched: old=%q new=%q", oldRef, newRef)
	}
	st := f.state(t)
	term := st.Terminals[newRef]
	if term == nil || term.State != "live" || term.Name != "odela" {
		t.Fatalf("relaunched terminal = %+v", term)
	}
	if info, err := os.Stat(afterRestart.Bots[0].Workspace); err != nil || !info.IsDir() {
		t.Fatalf("workspace lost after reconcile: %v", err)
	}
	if _, err := os.Stat(filepath.Join(f.dataDir, "bots", "odela", "meta.json")); err != nil {
		t.Fatalf("odela meta missing after reconcile: %v", err)
	}
}

func TestE2ESendFailureVisibleNotice(t *testing.T) {
	f := newFixture(t)
	f.start(t)
	rpc := newRPCClient(t, f.socketPath)
	defer rpc.close()
	es := subscribeEvents(t, f.socketPath)

	setOdelaTerminal(t, f, func(term *fakehc.Terminal) { term.Status = "blocked" })
	var res model.SendToBotResult
	rpc.mustResult(t, "messages.sendToBot", map[string]any{"botId": "odela", "text": "blocked message"}, &res)
	if res.Delivered || res.Notice == nil {
		t.Fatalf("blocked send result = %+v", res)
	}
	if res.Notice.Role != model.RoleSystem || res.Notice.Kind != model.KindText ||
		!strings.Contains(res.Notice.Text, "发送失败") || !strings.Contains(res.Notice.Text, "blocked") {
		t.Fatalf("notice = %+v", res.Notice)
	}
	es.waitFor(t, 3*time.Second, func(e wireEvent) bool {
		return e.Type == model.EventMessageCreated && e.Message != nil && e.Message.ID == res.Message.ID
	})
	es.waitFor(t, 3*time.Second, func(e wireEvent) bool {
		return e.Type == model.EventMessageCreated && e.Message != nil && e.Message.ID == res.Notice.ID
	})
	var listed model.ListMessagesResult
	rpc.mustResult(t, "messages.list", map[string]any{"botId": "odela"}, &listed)
	if len(listed.Messages) != 2 || listed.Messages[1].ID != res.Notice.ID {
		t.Fatalf("timeline after failure = %+v", listed.Messages)
	}
	st := f.state(t)
	_, term := findTerminalByName(st, "odela")
	if term == nil || len(term.Sent) != 0 {
		t.Fatalf("blocked terminal received text: %+v", term)
	}
}

func TestE2EAmbiguousBotName(t *testing.T) {
	f := newFixture(t)
	for _, item := range []struct{ id, name string }{{"z1", "dup"}, {"z2", "dup"}} {
		dir := filepath.Join(f.dataDir, "bots", item.id)
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
		meta := model.BotMeta{
			ID: item.id, Name: item.name, Color: "#3ecf9a",
			Workspace: filepath.Join(f.wsRoot, item.id), Agent: "pi",
			CreatedAt: "2026-01-01T00:00:00.000Z",
		}
		raw, _ := jsonMarshalIndent(meta)
		if err := os.WriteFile(filepath.Join(dir, "meta.json"), raw, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	f.start(t)
	rpc := newRPCClient(t, f.socketPath)
	defer rpc.close()
	rpc.expectError(t, "bots.get", map[string]any{"id": "dup"}, -32602, model.KindInvalidParams)
	var byID model.BotResult
	rpc.mustResult(t, "bots.get", map[string]any{"id": "z1"}, &byID)
	if byID.Bot.ID != "z1" {
		t.Fatalf("id resolution should win: %+v", byID.Bot)
	}
}
