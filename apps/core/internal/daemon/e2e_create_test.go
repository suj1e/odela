package daemon_test

import (
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"github.com/suj1e/odela/apps/core/internal/fakehc"
	"github.com/suj1e/odela/apps/core/internal/model"
)

var namePattern = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,31}$`)

func TestE2ECreateSuggestDeleteReference(t *testing.T) {
	f := newFixture(t)
	f.start(t)
	rpc := newRPCClient(t, f.socketPath)
	defer rpc.close()
	es := subscribeEvents(t, f.socketPath)

	base := f.state(t)
	runCountBefore := countMethod(base, "terminal.run")
	var sug model.SuggestBotResult
	rpc.mustResult(t, "bots.suggest", nil, &sug)
	if !namePattern.MatchString(sug.Name) || !strings.Contains(strings.Join(modelPalette(), ","), sug.Color) {
		t.Fatalf("suggested name/color = %q/%q", sug.Name, sug.Color)
	}
	if sug.Workspace != filepath.Join(f.wsRoot, sug.Name) {
		t.Fatalf("suggested workspace = %q", sug.Workspace)
	}
	if _, err := os.Stat(sug.Workspace); !os.IsNotExist(err) {
		t.Fatalf("suggest must not create workspace, stat err=%v", err)
	}
	afterSuggest := f.state(t)
	if countMethod(afterSuggest, "terminal.run") != runCountBefore || len(afterSuggest.Terminals) != len(base.Terminals) {
		t.Fatalf("bots.suggest had side effects")
	}
	var sugColor model.SuggestBotResult
	rpc.mustResult(t, "bots.suggest", map[string]any{"color": "#ABCDEF"}, &sugColor)
	if sugColor.Color != "#abcdef" {
		t.Fatalf("suggest color normalize = %q", sugColor.Color)
	}
	rpc.expectError(t, "bots.suggest", map[string]any{"color": "red"}, -32004, model.KindInvalidColor)

	var created model.BotResult
	rpc.mustResult(t, "bots.create", map[string]any{"name": "alpha", "color": "#123456"}, &created)
	botID := created.Bot.ID
	if !regexp.MustCompile(`^b_[0-9a-f]{12}$`).MatchString(botID) {
		t.Fatalf("bot id = %q", botID)
	}
	if created.Bot.Name != "alpha" || created.Bot.Color != "#123456" || created.Bot.Agent != "pi" ||
		created.Bot.Workspace != filepath.Join(f.wsRoot, "alpha") || created.Bot.TerminalRef == "" {
		t.Fatalf("created bot = %+v", created.Bot)
	}
	if info, err := os.Stat(created.Bot.Workspace); err != nil || !info.IsDir() {
		t.Fatalf("created workspace missing: %v", err)
	}
	ev := es.waitFor(t, 3e9, func(e wireEvent) bool {
		return e.Type == model.EventBotCreated && e.Bot != nil && e.Bot.ID == botID
	})
	if ev.Bot == nil || ev.Bot.Name != "alpha" {
		t.Fatalf("bot.created event = %+v", ev)
	}

	st := f.state(t)
	term := st.Terminals[created.Bot.TerminalRef]
	if term == nil || term.Name != "alpha" || len(term.Argv) != 1 || term.Argv[0] != "pi" {
		t.Fatalf("alpha terminal = %+v", term)
	}
	if len(term.Env) != 2 || term.Env["ODELA_BOT_ID"] != botID || term.Env["ODELA_SOCKET"] != f.socketPath {
		t.Fatalf("alpha env = %#v", term.Env)
	}
	if term.Labels["odela"] != "managed" || term.Labels["odela.bot"] != botID || !term.NoParent || !term.OutliveParent {
		t.Fatalf("alpha labels/flags = %#v no_parent=%v outlive=%v", term.Labels, term.NoParent, term.OutliveParent)
	}

	var dup model.BotResult
	rpc.mustResult(t, "bots.create", map[string]any{"name": "alpha", "color": "#123456"}, &dup)
	if dup.Bot.Name != "alpha-2" || dup.Bot.Workspace != filepath.Join(f.wsRoot, "alpha-2") {
		t.Fatalf("duplicate name resolution = %+v", dup.Bot)
	}
	var dupDefault model.BotResult
	rpc.mustResult(t, "bots.create", map[string]any{"name": "odela"}, &dupDefault)
	if dupDefault.Bot.Name != "odela-2" {
		t.Fatalf("duplicate odela name = %+v", dupDefault.Bot)
	}
	var random model.BotResult
	rpc.mustResult(t, "bots.create", nil, &random)
	if !namePattern.MatchString(random.Bot.Name) || random.Bot.Color == "" {
		t.Fatalf("random bot = %+v", random.Bot)
	}
	for _, bad := range []string{"../evil", "a/b", "UPPER", "bad name", "-lead"} {
		rpc.expectError(t, "bots.create", map[string]any{"name": bad}, -32003, model.KindInvalidBotName)
	}
	rpc.expectError(t, "bots.create", map[string]any{"name": "ok", "color": "blue"}, -32004, model.KindInvalidColor)
	if _, err := os.Stat(filepath.Join(f.wsRoot, "..", "evil")); err == nil {
		t.Fatalf("path traversal created workspace outside root")
	}

	var byID, byName model.BotResult
	rpc.mustResult(t, "bots.get", map[string]any{"id": botID}, &byID)
	rpc.mustResult(t, "bots.get", map[string]any{"id": "alpha"}, &byName)
	if byID.Bot.ID != botID || byName.Bot.ID != botID {
		t.Fatalf("resolve id/name = %q / %q", byID.Bot.ID, byName.Bot.ID)
	}
	var sent model.SendToBotResult
	rpc.mustResult(t, "messages.sendToBot", map[string]any{"botId": "alpha", "text": "via name"}, &sent)
	if !sent.Delivered {
		t.Fatalf("send via name not delivered: %+v", sent)
	}
	var byNameMsgs, byIDMsgs model.ListMessagesResult
	rpc.mustResult(t, "messages.list", map[string]any{"botId": "alpha"}, &byNameMsgs)
	rpc.mustResult(t, "messages.list", map[string]any{"botId": botID}, &byIDMsgs)
	if len(byNameMsgs.Messages) != 1 || len(byIDMsgs.Messages) != 1 || byNameMsgs.Messages[0].ID != byIDMsgs.Messages[0].ID {
		t.Fatalf("timeline via name/id mismatch: %+v / %+v", byNameMsgs, byIDMsgs)
	}

	var del model.DeleteBotResult
	rpc.mustResult(t, "bots.delete", map[string]any{"id": "alpha"}, &del)
	if !del.Deleted || del.ID != botID {
		t.Fatalf("delete result = %+v", del)
	}
	es.waitFor(t, 3e9, func(e wireEvent) bool {
		return e.Type == model.EventBotDeleted && e.BotID == botID
	})
	if _, err := os.Stat(filepath.Join(f.dataDir, "bots", botID)); !os.IsNotExist(err) {
		t.Fatalf("bot record dir still exists: %v", err)
	}
	if _, err := os.Stat(filepath.Join(f.wsRoot, "alpha")); !os.IsNotExist(err) {
		t.Fatalf("workspace dir still exists: %v", err)
	}
	final := f.state(t)
	if _, ok := final.Terminals[created.Bot.TerminalRef]; ok {
		t.Fatalf("terminal not removed from fake hc")
	}
	sawKill, sawRm := false, false
	for _, c := range final.Calls {
		if c.Method == "terminal.kill" && c.Terminal == created.Bot.TerminalRef {
			sawKill = true
		}
		if c.Method == "terminal.rm" && c.Terminal == created.Bot.TerminalRef {
			sawRm = true
		}
	}
	if !sawKill || !sawRm {
		t.Fatalf("delete did not call terminal.kill/rm: kill=%v rm=%v", sawKill, sawRm)
	}
	var delDup model.DeleteBotResult
	rpc.mustResult(t, "bots.delete", map[string]any{"id": dup.Bot.ID}, &delDup)
	if delDup.ID != dup.Bot.ID {
		t.Fatalf("delete by id = %+v", delDup)
	}
	rpc.expectError(t, "bots.get", map[string]any{"id": "alpha"}, -32001, model.KindBotNotFound)
	rpc.expectError(t, "bots.delete", map[string]any{"id": "alpha"}, -32001, model.KindBotNotFound)
	rpc.expectError(t, "bots.get", map[string]any{"id": "../evil"}, -32602, model.KindInvalidParams)
	rpc.expectError(t, "bots.get", map[string]any{"id": "missing"}, -32001, model.KindBotNotFound)
}

func countMethod(st fakehc.State, method string) int {
	n := 0
	for _, c := range st.Calls {
		if c.Method == method {
			n++
		}
	}
	return n
}

func modelPalette() []string {
	return []string{"#3ecf9a", "#9b5cf6", "#ec4fa0", "#3b82f6", "#3fbf6f", "#f97316", "#f2c14e", "#ef5f5f"}
}
