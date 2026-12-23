package daemon_test

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/fakehc"
	"github.com/suj1e/odela/apps/core/internal/model"
)

func TestE2EOldaDefaultBotAndConfig(t *testing.T) {
	f := newFixture(t)
	f.start(t)
	rpc := newRPCClient(t, f.socketPath)
	defer rpc.close()

	var list model.ListBotsResult
	rpc.mustResult(t, "bots.list", nil, &list)
	if len(list.Bots) != 1 {
		t.Fatalf("bots = %+v, want 1 odela default bot", list.Bots)
	}
	bot := list.Bots[0]
	if bot.ID != "odela" || bot.Name != "odela" {
		t.Fatalf("default bot id/name = %q/%q, want odela/odela", bot.ID, bot.Name)
	}
	if bot.Color != "#3ecf9a" || bot.Agent != "pi" {
		t.Fatalf("default bot color/agent = %q/%q", bot.Color, bot.Agent)
	}
	wantWorkspace := filepath.Join(f.wsRoot, "odela")
	if bot.Workspace != wantWorkspace {
		t.Fatalf("workspace = %q, want %q", bot.Workspace, wantWorkspace)
	}
	if info, err := os.Stat(bot.Workspace); err != nil || !info.IsDir() {
		t.Fatalf("workspace dir missing: %v", err)
	}
	if bot.TerminalRef == "" || bot.CreatedAt == "" {
		t.Fatalf("default bot missing terminal_ref/created_at: %+v", bot.BotMeta)
	}
	if bot.Status == nil || *bot.Status != model.StatusIdle {
		t.Fatalf("default status = %v, want idle", bot.Status)
	}
	if bot.LastMessage != nil {
		t.Fatalf("last_message = %+v, want nil", bot.LastMessage)
	}

	configJSON, err := os.ReadFile(filepath.Join(f.dataDir, "config.json"))
	if err != nil || !strings.Contains(string(configJSON), `"default_agent": "pi"`) {
		t.Fatalf("config.json = %s, err=%v", configJSON, err)
	}
	metaJSON, err := os.ReadFile(filepath.Join(f.dataDir, "bots", "odela", "meta.json"))
	if err != nil || !strings.Contains(string(metaJSON), `"terminal_ref"`) {
		t.Fatalf("meta.json = %s, err=%v", metaJSON, err)
	}

	var cfg model.ConfigResult
	rpc.mustResult(t, "config.get", nil, &cfg)
	if cfg.DefaultAgent != "pi" || !filepath.IsAbs(cfg.WorkspaceRoot) || !filepath.IsAbs(cfg.DataDir) {
		t.Fatalf("config = %+v", cfg)
	}
	if cfg.WorkspaceRoot != filepath.Clean(f.wsRoot) || cfg.DataDir != filepath.Clean(f.dataDir) {
		t.Fatalf("config paths = %+v", cfg)
	}

	st := f.state(t)
	var term *fakehc.Terminal
	for _, candidate := range st.Terminals {
		if candidate.Name == "odela" {
			term = candidate
		}
	}
	if term == nil || term.State != "live" {
		t.Fatalf("fake terminal for odela = %+v", term)
	}
	if len(term.Argv) != 1 || term.Argv[0] != "pi" {
		t.Fatalf("terminal argv = %#v, want [pi]", term.Argv)
	}
	if len(term.Env) != 2 || term.Env["ODELA_BOT_ID"] != "odela" || term.Env["ODELA_SOCKET"] != f.socketPath {
		t.Fatalf("terminal env = %#v", term.Env)
	}
	if term.Labels["odela"] != "managed" || term.Labels["odela.bot"] != "odela" {
		t.Fatalf("terminal labels = %#v", term.Labels)
	}
	if !term.NoParent || !term.OutliveParent || !term.NoNotify {
		t.Fatalf("terminal isolation flags = no_parent:%v outlive:%v no_notify:%v", term.NoParent, term.OutliveParent, term.NoNotify)
	}

	resp := rpc.call(t, "messages.list", map[string]any{"botId": "odela"})
	var raw struct {
		Messages json.RawMessage `json:"messages"`
	}
	if err := json.Unmarshal(resp.Result, &raw); err != nil {
		t.Fatalf("decode messages result: %v", err)
	}
	if string(raw.Messages) != "[]" {
		t.Fatalf("empty messages = %s, want []", raw.Messages)
	}
}
