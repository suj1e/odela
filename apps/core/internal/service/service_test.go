package service

import (
	"context"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/suj1e/odela/apps/core/internal/fakehc"
	"github.com/suj1e/odela/apps/core/internal/hc"
	"github.com/suj1e/odela/apps/core/internal/hub"
	"github.com/suj1e/odela/apps/core/internal/model"
	"github.com/suj1e/odela/apps/core/internal/store"
)

type serviceHarness struct {
	svc       *Service
	store     *store.Store
	hub       *hub.Hub
	hc        *hc.Client
	wsRoot    string
	statePath string
}

func newHarness(t *testing.T) *serviceHarness {
	t.Helper()
	exe, err := os.Executable()
	if err != nil {
		t.Fatalf("os.Executable: %v", err)
	}
	statePath := filepath.Join(t.TempDir(), "fake-hc.json")
	t.Setenv("ODELA_FAKE_HC", "1")
	t.Setenv("ODELA_FAKE_HC_STATE", statePath)
	st, err := store.New(t.TempDir(), nil)
	if err != nil {
		t.Fatalf("store.New: %v", err)
	}
	h := hub.New()
	wsRoot := filepath.Join(t.TempDir(), "workspace")
	client := hc.New(exe)
	client.Timeout = 2 * time.Second
	client.SendTimeout = 2 * time.Second
	client.EventBackoff = 10 * time.Millisecond
	client.RequestBackoff = 10 * time.Millisecond
	client.Heartbeat = 5 * time.Second
	t.Cleanup(func() { _ = client.Close() })
	svc := New(Options{
		Store:         st,
		HC:            client,
		Hub:           h,
		Logger:        slog.New(slog.NewTextHandler(io.Discard, nil)),
		WorkspaceRoot: wsRoot,
		SocketPath:    filepath.Join(t.TempDir(), "odela.sock"),
		Agent:         "pi",
	})
	return &serviceHarness{svc: svc, store: st, hub: h, hc: client, wsRoot: wsRoot, statePath: statePath}
}

func (h *serviceHarness) seedBot(t *testing.T, id, name, terminalRef string) model.BotMeta {
	t.Helper()
	ws := filepath.Join(h.wsRoot, name)
	if err := os.MkdirAll(ws, 0o755); err != nil {
		t.Fatalf("mkdir workspace: %v", err)
	}
	meta := model.BotMeta{
		ID:          id,
		Name:        name,
		Color:       "#3ecf9a",
		Workspace:   ws,
		Agent:       "pi",
		TerminalRef: terminalRef,
		CreatedAt:   "2026-01-01T00:00:00.000Z",
	}
	if err := h.store.SaveMeta(meta); err != nil {
		t.Fatalf("SaveMeta: %v", err)
	}
	return meta
}

func (h *serviceHarness) seedTerminal(t *testing.T, id, name, status string) {
	t.Helper()
	err := fakehc.WithState(h.statePath, func(st *fakehc.State) error {
		st.Terminals[id] = &fakehc.Terminal{
			Name:   name,
			State:  "live",
			Status: status,
			Labels: hc.ManagedLabels(name),
		}
		return nil
	})
	if err != nil {
		t.Fatalf("seed fake terminal: %v", err)
	}
}

func (h *serviceHarness) fakeState(t *testing.T) fakehc.State {
	t.Helper()
	st, err := fakehc.ReadState(h.statePath)
	if err != nil {
		t.Fatalf("fakehc.ReadState: %v", err)
	}
	return st
}

func (h *serviceHarness) updateFake(t *testing.T, fn func(*fakehc.State)) {
	t.Helper()
	if err := fakehc.WithState(h.statePath, func(st *fakehc.State) error {
		fn(st)
		return nil
	}); err != nil {
		t.Fatalf("update fake state: %v", err)
	}
}

func requireAppError(t *testing.T, err error, code int, kind string) {
	t.Helper()
	if err == nil {
		t.Fatalf("expected error %d %s, got nil", code, kind)
	}
	appErr, ok := model.AsError(err)
	if !ok || appErr.Code != code || appErr.Kind != kind {
		t.Fatalf("error = %v, want code=%d kind=%s", err, code, kind)
	}
}

func TestMessageSelectionValidationAndConfigPaths(t *testing.T) {
	h := newHarness(t)
	h.seedBot(t, "b_alpha", "alpha", "")
	ctx := context.Background()
	for i, text := range []string{"one", "two", "three"} {
		if _, err := h.svc.SendToUser(ctx, "alpha", text, nil); err != nil {
			t.Fatalf("send %d: %v", i, err)
		}
	}
	zero := 0
	_, err := h.svc.ListMessages(ctx, "alpha", "", &zero)
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	neg := -2
	_, err = h.svc.ListMessages(ctx, "alpha", "", &neg)
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	over := 1001
	_, err = h.svc.ListMessages(ctx, "alpha", "", &over)
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)

	two := 2
	res, err := h.svc.ListMessages(ctx, "alpha", "", &two)
	if err != nil || len(res.Messages) != 2 || res.Messages[0].Text != "two" {
		t.Fatalf("limit 2 = %+v, %v", res.Messages, err)
	}
	res, err = h.svc.ListMessages(ctx, "alpha", "", nil)
	if err != nil || len(res.Messages) != 3 {
		t.Fatalf("default limit = %+v, %v", res.Messages, err)
	}
	res, err = h.svc.ListMessages(ctx, "alpha", res.Messages[0].ID, nil)
	if err != nil || len(res.Messages) != 2 || res.Messages[0].Text != "two" {
		t.Fatalf("after cursor = %+v, %v", res.Messages, err)
	}
	unknown, err := h.svc.ListMessages(ctx, "alpha", "m_missing", nil)
	if err != nil || unknown.Messages == nil || len(unknown.Messages) != 0 {
		t.Fatalf("unknown cursor = %#v, %v", unknown.Messages, err)
	}
	_, err = normalizeOptions([]string{"ok", " "})
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)
	tooMany := make([]string, maxAskOptions+1)
	for i := range tooMany {
		tooMany[i] = "x"
	}
	_, err = normalizeOptions(tooMany)
	requireAppError(t, err, model.CodeInvalidParams, model.KindInvalidParams)

	cfg, err := h.svc.GetConfig(ctx)
	if err != nil {
		t.Fatalf("GetConfig: %v", err)
	}
	if cfg.DefaultAgent != "pi" || !filepath.IsAbs(cfg.WorkspaceRoot) || !filepath.IsAbs(cfg.DataDir) {
		t.Fatalf("config = %+v", cfg)
	}
	if cfg.WorkspaceRoot != filepath.Clean(h.wsRoot) || cfg.DataDir != h.store.DataDir() {
		t.Fatalf("config paths = %+v", cfg)
	}

	t.Chdir(t.TempDir())
	relClient := hc.New("hc")
	defer relClient.Close()
	relSvc := New(Options{
		Store:         h.store,
		HC:            relClient,
		Hub:           hub.New(),
		WorkspaceRoot: "relative-workspace",
		SocketPath:    "test.sock",
		Agent:         "pi",
	})
	relCfg, err := relSvc.GetConfig(ctx)
	if err != nil || !filepath.IsAbs(relCfg.WorkspaceRoot) || !strings.HasSuffix(relCfg.WorkspaceRoot, "relative-workspace") {
		t.Fatalf("relative workspace config = %+v, %v", relCfg, err)
	}
	relSug, err := relSvc.SuggestBot(ctx, "")
	if err != nil || !filepath.IsAbs(relSug.Workspace) || !strings.HasPrefix(relSug.Workspace, relCfg.WorkspaceRoot) {
		t.Fatalf("relative suggest = %+v, %v", relSug, err)
	}
}
