package daemon_test

import (
	"bufio"
	"bytes"
	"context"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/daemon"
	"github.com/suj1e/odela/apps/core/internal/hc"
	"github.com/suj1e/odela/apps/core/internal/model"
	"github.com/suj1e/odela/apps/core/internal/socket"
)

// TestRealDaemonSmoke runs the daemon against real hc + pi and exercises the
// full RPC/event path (default odela bot, OSC 7501 status events, multiline
// dash send, askUser/answer) and cleans up the terminal. Enabled explicitly:
//
//	ODELA_REAL_HC_SMOKE=1 go test ./internal/daemon -run TestRealDaemonSmoke -v
func TestRealDaemonSmoke(t *testing.T) {
	if os.Getenv("ODELA_REAL_HC_SMOKE") != "1" {
		t.Skip("set ODELA_REAL_HC_SMOKE=1 to run real daemon + hc + pi smoke")
	}
	base := t.TempDir()
	opts := daemon.Options{
		DataDir:       filepath.Join(base, "data"),
		SocketPath:    filepath.Join(base, "odela.sock"),
		WorkspaceRoot: filepath.Join(base, "workspace"),
		HCPath:        "hc",
		Agent:         "pi",
		Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
	}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- daemon.Run(ctx, opts) }()
	defer func() {
		cancel()
		select {
		case err := <-done:
			if err != nil {
				t.Errorf("daemon.Run: %v", err)
			}
		case <-time.After(5 * time.Second):
			t.Errorf("daemon did not stop")
		}
	}()
	waitRealReady(t, opts.SocketPath)

	hcClient := hc.New("hc")
	hcClient.Timeout = 20 * time.Second
	hcClient.SendTimeout = 75 * time.Second
	defer func() { _ = hcClient.Close() }()

	rpc := newRPCClient(t, opts.SocketPath)
	rpc.Timeout = 90 * time.Second // send/answer may wait for hc draft/quiet
	defer rpc.close()
	es := subscribeEvents(t, opts.SocketPath)

	var list model.ListBotsResult
	rpc.mustResult(t, "bots.list", nil, &list)
	if len(list.Bots) != 1 || list.Bots[0].ID != "odela" || list.Bots[0].Name != "odela" {
		t.Fatalf("real smoke default bot = %+v", list.Bots)
	}
	ref := list.Bots[0].TerminalRef
	if ref == "" {
		t.Fatalf("default odela bot has no terminal_ref")
	}
	cleaned := false
	cleanup := func() {
		if cleaned || ref == "" {
			return
		}
		cleaned = true
		cctx, ccancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer ccancel()
		_, _ = hcClient.Kill(cctx, ref)
		deadline := time.Now().Add(5 * time.Second)
		for time.Now().Before(deadline) {
			if term, err := hcClient.Get(cctx, ref); err != nil || term.State == "finished" {
				break
			}
			time.Sleep(50 * time.Millisecond)
		}
		_ = hcClient.Remove(cctx, ref)
	}
	defer cleanup()

	// 1) Official OSC 7501 status arrives through daemon events (event-driven).
	idleEv := es.waitFor(t, 30*time.Second, func(e wireEvent) bool {
		return e.Type == model.EventBotStatus && e.BotID == "odela" && statusText(e) == `"idle"`
	})
	t.Logf("daemon bot.status event: %+v", idleEv)

	term, err := hcClient.Get(context.Background(), ref)
	if err != nil {
		t.Fatalf("official terminal.get %s: %v", ref, err)
	}
	if term.State != "live" || term.Status == nil || term.Status.App != "pi" {
		t.Fatalf("real pi terminal = %+v", term)
	}
	t.Logf("official terminal.get: state=%s agent=%s status=%s labels=%v argv=%v",
		term.State, term.Status.App, term.Status.State, term.Labels, term.Argv)

	// 2) Send multiline + hyphen text through odela RPC -> official terminal.send.
	text := "- smoke line one\nsecond line -- with dashes"
	var sent model.SendToBotResult
	rpc.mustResult(t, "messages.sendToBot", map[string]any{"botId": "odela", "text": text}, &sent)
	if !sent.Delivered || sent.Notice != nil {
		t.Fatalf("sendToBot = %+v", sent)
	}
	es.waitFor(t, 10*time.Second, func(e wireEvent) bool {
		return e.Type == model.EventMessageCreated && e.Message != nil && e.Message.ID == sent.Message.ID
	})
	t.Logf("messages.sendToBot delivered multiline + leading/trailing dashes")

	sawActivity := false
	activityDeadline := time.Now().Add(20 * time.Second)
	for !sawActivity && time.Now().Before(activityDeadline) {
		select {
		case ev := <-es.events:
			if ev.Type == model.EventBotStatus && ev.BotID == "odela" &&
				(statusText(ev) == `"working"` || statusText(ev) == `"done"`) {
				t.Logf("daemon bot.status event after send: %s", statusText(ev))
				sawActivity = true
			}
		case <-time.After(200 * time.Millisecond):
		}
	}
	if !sawActivity {
		t.Logf("note: no working/done status event sampled within 20s")
	}
	// Let pi settle (idle/done) before the answer so the real terminal is not
	// mid-turn / showing a prompt when terminal.send delivers the answer.
	settleDeadline := time.Now().Add(25 * time.Second)
	for time.Now().Before(settleDeadline) {
		cur, gerr := hcClient.Get(context.Background(), ref)
		if gerr != nil {
			break
		}
		if cur.Status != nil && (cur.Status.State == "idle" || cur.Status.State == "done") {
			t.Logf("pi settled before answer: status=%s", cur.Status.State)
			break
		}
		time.Sleep(150 * time.Millisecond)
	}

	// 3) askUser / answer through daemon events.
	var ask model.MessageResult
	rpc.mustResult(t, "messages.askUser", map[string]any{
		"botId": "odela", "text": "real smoke question?", "options": []string{"yes", "no"},
	}, &ask)
	if ask.Message.Kind != model.KindQuestion || ask.Message.Answered == nil || *ask.Message.Answered {
		t.Fatalf("askUser message = %+v", ask.Message)
	}
	es.waitFor(t, 10*time.Second, func(e wireEvent) bool {
		return e.Type == model.EventMessageCreated && e.Message != nil && e.Message.ID == ask.Message.ID
	})
	var ans model.AnswerResult
	rpc.mustResult(t, "messages.answer", map[string]any{
		"botId": "odela", "messageId": ask.Message.ID, "text": "yes",
	}, &ans)
	if !ans.Delivered || ans.Question.Answered == nil || !*ans.Question.Answered {
		notice := ""
		if ans.Notice != nil {
			notice = ans.Notice.Text
		}
		if cur, gerr := hcClient.Get(context.Background(), ref); gerr == nil {
			t.Logf("pi at failed answer: state=%s status=%+v", cur.State, cur.Status)
		}
		t.Fatalf("answer = %+v notice=%q", ans, notice)
	}
	es.waitFor(t, 10*time.Second, func(e wireEvent) bool {
		return e.Type == model.EventMessageCreated && e.Message != nil &&
			e.Message.ID == ans.Message.ID && e.QuestionID == ask.Message.ID
	})
	t.Logf("askUser/answer events verified: question=%s answer=%s", ask.Message.ID, ans.Message.ID)

	// 4) Delete Bot via RPC cleans up the real hc terminal and paths.
	var del model.DeleteBotResult
	rpc.mustResult(t, "bots.delete", map[string]any{"id": "odela"}, &del)
	if !del.Deleted || del.ID != "odela" {
		t.Fatalf("delete = %+v", del)
	}
	cleaned = true
	es.waitFor(t, 10*time.Second, func(e wireEvent) bool {
		return e.Type == model.EventBotDeleted && e.BotID == "odela"
	})
	if _, err := hcClient.Get(context.Background(), ref); !hc.IsKind(err, "not_found") {
		t.Fatalf("terminal still present after delete: %v", err)
	}
	t.Logf("delete cleaned real hc terminal %s (terminal.get now not_found)", ref)
}

func waitRealReady(t *testing.T, socketPath string) {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for time.Now().Before(deadline) {
		ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
		conn, err := socket.Dial(ctx, socketPath)
		cancel()
		if err != nil {
			time.Sleep(20 * time.Millisecond)
			continue
		}
		_ = conn.SetDeadline(time.Now().Add(2 * time.Second))
		_, _ = conn.Write([]byte(`{"jsonrpc":"2.0","id":1,"method":"bots.list","params":{}}` + "\n"))
		line, readErr := bufio.NewReader(conn).ReadBytes('\n')
		_ = conn.Close()
		if readErr == nil && bytes.Contains(line, []byte(`"result"`)) {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("daemon did not become ready on %s", socketPath)
}
