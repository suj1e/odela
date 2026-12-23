// Package service holds odela daemon business logic: Bot lifecycle, message
// timeline operations, hc delivery, official hc event status updates and
// startup reconciliation.
package service

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/suj1e/odela/apps/core/internal/hc"
	"github.com/suj1e/odela/apps/core/internal/hub"
	"github.com/suj1e/odela/apps/core/internal/model"
	"github.com/suj1e/odela/apps/core/internal/store"
)

// Options wires a Service to its collaborators.
type Options struct {
	Store         *store.Store
	HC            *hc.Client
	Hub           *hub.Hub
	Logger        *slog.Logger
	WorkspaceRoot string
	SocketPath    string
	Agent         string
}

// Service owns all mutations to the store and hc terminals.
type Service struct {
	store         *store.Store
	hc            *hc.Client
	hub           *hub.Hub
	logger        *slog.Logger
	workspaceRoot string
	socketPath    string
	agent         string

	// lifecycleMu serializes create/delete/init and name/id allocation.
	lifecycleMu sync.Mutex
	// botMu guards per-bot locks; per-bot locks serialize timeline mutations
	// and hc calls for one bot without blocking other bots or listings.
	botMu    sync.Mutex
	botLocks map[string]*sync.Mutex
	// statusMu guards statuses; hc runs outside this lock.
	statusMu sync.Mutex
	statuses map[string]statusValue
}

// New builds a Service; zero-value options fall back to safe defaults.
func New(opts Options) *Service {
	logger := opts.Logger
	if logger == nil {
		logger = slog.New(slog.NewTextHandler(io.Discard, nil))
	}
	agent := opts.Agent
	if agent == "" {
		agent = model.DefaultConfig().DefaultAgent
	}
	workspaceRoot := opts.WorkspaceRoot
	if workspaceRoot == "" {
		if home, err := os.UserHomeDir(); err == nil {
			workspaceRoot = filepath.Join(home, "odela-workspace")
		} else {
			workspaceRoot = "odela-workspace"
		}
	}
	if abs, err := filepath.Abs(workspaceRoot); err == nil {
		workspaceRoot = abs
	}
	return &Service{
		store:         opts.Store,
		hc:            opts.HC,
		hub:           opts.Hub,
		logger:        logger,
		workspaceRoot: workspaceRoot,
		socketPath:    opts.SocketPath,
		agent:         agent,
		botLocks:      make(map[string]*sync.Mutex),
		statuses:      make(map[string]statusValue),
	}
}

func (s *Service) botLock(id string) *sync.Mutex {
	s.botMu.Lock()
	defer s.botMu.Unlock()
	lock, ok := s.botLocks[id]
	if !ok {
		lock = &sync.Mutex{}
		s.botLocks[id] = lock
	}
	return lock
}

// launchTerminal starts one agent via official hc terminal.run.
func (s *Service) launchTerminal(ctx context.Context, meta model.BotMeta) (model.BotMeta, hc.Terminal, error) {
	agent := meta.Agent
	if agent == "" {
		agent = s.agent
	}
	terminalName := filepath.Base(meta.Workspace)
	if terminalName == "." || terminalName == string(filepath.Separator) || terminalName == "" {
		terminalName = meta.Name
	}
	terminal, err := s.hc.Run(ctx, hc.LaunchSpec{
		Name:      terminalName,
		Workspace: meta.Workspace,
		Agent:     agent,
		BotID:     meta.ID,
		Socket:    s.socketPath,
	})
	if err != nil {
		return meta, hc.Terminal{}, err
	}
	meta.Agent = agent
	meta.TerminalRef = terminal.Address
	return meta, terminal, nil
}

// Init ensures the workspace root, the default "odela" Bot and live terminals
// for every recorded Bot. Liveness comes from official terminal.list; dead or
// missing terminals are relaunched via terminal.run.
func (s *Service) Init(ctx context.Context) error {
	s.lifecycleMu.Lock()
	defer s.lifecycleMu.Unlock()

	if err := os.MkdirAll(s.workspaceRoot, 0o755); err != nil {
		return fmt.Errorf("create workspace root: %w", err)
	}
	if _, err := s.store.GetMeta(model.DefaultBotID); errors.Is(err, store.ErrNotFound) {
		meta := model.BotMeta{
			ID:        model.DefaultBotID,
			Name:      model.DefaultBotName,
			Color:     DefaultColor,
			Avatar:    string(model.DeriveAvatar(model.DefaultBotID)),
			Workspace: filepath.Join(s.workspaceRoot, model.DefaultBotName),
			Agent:     s.agent,
			CreatedAt: model.NowTimestamp(),
		}
		if err := os.MkdirAll(meta.Workspace, 0o755); err != nil {
			return fmt.Errorf("create default workspace: %w", err)
		}
		if err := s.store.SaveMeta(meta); err != nil {
			return fmt.Errorf("save default bot: %w", err)
		}
		s.logger.Info("created default bot", "bot", meta.ID, "workspace", meta.Workspace)
	} else if err != nil {
		return fmt.Errorf("load default bot: %w", err)
	}

	metas, err := s.store.ListMeta()
	if err != nil {
		return fmt.Errorf("list bots: %w", err)
	}
	for i := range metas {
		if metas[i].Workspace == "" {
			metas[i].Workspace = filepath.Join(s.workspaceRoot, metas[i].Name)
		}
		if err := os.MkdirAll(metas[i].Workspace, 0o755); err != nil {
			s.logger.Warn("ensure workspace failed", "bot", metas[i].ID, "err", err)
		}
		if _, err := s.store.EnsureReadState(metas[i].ID); err != nil {
			s.logger.Warn("ensure read state failed", "bot", metas[i].ID, "err", err)
		}
		if err := s.store.GCBotAttachments(metas[i].ID, time.Now(), 24*time.Hour); err != nil {
			s.logger.Warn("attachment gc failed", "bot", metas[i].ID, "err", err)
		}
	}
	terminals, listErr := s.hc.List(ctx, hc.ListFilter{Labels: hc.ManagedFilterLabels()})
	if listErr != nil {
		// Keep existing terminal_ref metadata for the next startup; never
		// interpret a failed list as "all dead" and remove/relaunch everything.
		s.logger.Warn("hc terminal.list failed; skipping reconcile", "err", listErr)
		return nil
	}
	live := make(map[string]hc.Terminal, len(terminals))
	for _, terminal := range terminals {
		live[terminal.Address] = terminal
	}
	for i := range metas {
		meta := metas[i]
		previousRef := meta.TerminalRef
		if previousRef != "" {
			if terminal, ok := live[previousRef]; ok && terminal.State == "live" {
				s.updateStatus(meta.ID, statusValueFromTerminal(terminal), false)
				continue
			}
			if rmErr := s.hc.Remove(ctx, previousRef); rmErr != nil {
				s.logger.Warn("remove dead hc terminal failed", "bot", meta.ID, "ref", previousRef, "err", rmErr)
			}
			meta.TerminalRef = ""
		}
		updated, terminal, launchErr := s.launchTerminal(ctx, meta)
		if launchErr != nil {
			s.logger.Warn("reconcile terminal failed", "bot", meta.ID, "err", launchErr)
			s.updateStatus(meta.ID, statusValue{Reason: reasonTerminalMissing}, false)
			continue
		}
		if err := s.store.SaveMeta(updated); err != nil {
			s.logger.Warn("save terminal ref failed", "bot", meta.ID, "err", err)
			continue
		}
		s.updateStatus(updated.ID, statusValueFromTerminal(terminal), false)
		s.logger.Info("bot terminal launched", "bot", updated.ID, "ref", updated.TerminalRef, "relaunch", previousRef != "")
	}
	return nil
}
