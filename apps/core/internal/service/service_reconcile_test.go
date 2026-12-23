package service

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/fakehc"
	"github.com/suj1e/odela/apps/core/internal/hc"
	"github.com/suj1e/odela/apps/core/internal/model"
)

func TestInitSkipsReconcileWhenTerminalListFails(t *testing.T) {
	h := newHarness(t)
	h.seedBot(t, model.DefaultBotID, model.DefaultBotName, "tKeep")
	h.updateFake(t, func(st *fakehc.State) { st.FailList = true })
	if err := h.svc.Init(context.Background()); err != nil {
		t.Fatalf("Init: %v", err)
	}
	meta, err := h.store.GetMeta(model.DefaultBotID)
	if err != nil {
		t.Fatalf("GetMeta: %v", err)
	}
	if meta.TerminalRef != "tKeep" {
		t.Fatalf("terminal_ref changed on list failure: %+v", meta)
	}
	st := h.fakeState(t)
	if len(st.Terminals) != 0 {
		t.Fatalf("Init launched a terminal despite list failure: %+v", st.Terminals)
	}
	for _, c := range st.Calls {
		if c.Method == "terminal.run" || c.Method == "terminal.rm" || c.Method == "terminal.kill" {
			t.Fatalf("Init called %s despite list failure", c.Method)
		}
	}
}

func TestServiceConsumesRealHCEventFixture(t *testing.T) {
	h := newHarness(t)
	h.seedBot(t, "b_fix", "fixture", "t7m")
	sub := h.hub.Subscribe()
	defer sub.Close()
	data, err := os.ReadFile(filepath.Join("..", "hc", "testdata", "real_events.ndjson"))
	if err != nil {
		t.Fatalf("read real hc event fixture: %v", err)
	}
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		var env struct {
			Method string          `json:"method"`
			Params json.RawMessage `json:"params"`
		}
		if json.Unmarshal([]byte(line), &env) != nil || env.Method != "event" {
			continue
		}
		var ev hc.Event
		if json.Unmarshal(env.Params, &ev) != nil || ev.Terminal != "t7m" {
			continue
		}
		h.svc.OnHCEvent(ev)
	}
	var statuses []string
	for {
		select {
		case ev := <-sub.C:
			if ev.Type != model.EventBotStatus {
				continue
			}
			s := "null"
			if ev.Status != nil {
				s = string(*ev.Status)
			}
			statuses = append(statuses, s+"/"+ev.Reason)
		default:
			joined := strings.Join(statuses, ",")
			if !strings.Contains(joined, "working") || !strings.Contains(joined, "done") ||
				!strings.Contains(joined, "null/terminal_missing") {
				t.Fatalf("statuses from real fixture = %v", statuses)
			}
			return
		}
	}
}
