package service

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/model"
	"github.com/suj1e/odela/apps/core/internal/store"
)

func invalidParams(message string) *model.Error {
	return model.NewError(model.CodeInvalidParams, model.KindInvalidParams, message)
}

func invalidBotName(message string) *model.Error {
	return model.NewError(model.CodeInvalidBotName, model.KindInvalidBotName, message)
}

func botNotFound(ref string) *model.Error {
	return model.NewError(model.CodeBotNotFound, model.KindBotNotFound, "bot not found: "+ref)
}

// resolveBot accepts a bot id or a unique name: id first, name fallback.
func (s *Service) resolveBot(ref string) (model.BotMeta, error) {
	if !model.ValidBotID(ref) {
		return model.BotMeta{}, invalidParams("invalid bot reference " + ref)
	}
	meta, err := s.store.GetMeta(ref)
	if err == nil {
		return meta, nil
	}
	if !errors.Is(err, store.ErrNotFound) && !errors.Is(err, store.ErrInvalidBotID) {
		return model.BotMeta{}, fmt.Errorf("load bot %s: %w", ref, err)
	}
	metas, listErr := s.store.ListMeta()
	if listErr != nil {
		return model.BotMeta{}, fmt.Errorf("list bots: %w", listErr)
	}
	var matches []model.BotMeta
	for _, candidate := range metas {
		if candidate.Name == ref {
			matches = append(matches, candidate)
		}
	}
	switch len(matches) {
	case 0:
		return model.BotMeta{}, botNotFound(ref)
	case 1:
		return matches[0], nil
	default:
		return model.BotMeta{}, invalidParams("ambiguous bot name: " + ref)
	}
}

func (s *Service) buildView(meta model.BotMeta) model.Bot {
	msgs, err := s.store.ReadMessages(meta.ID)
	if err != nil {
		s.logger.Warn("read messages failed", "bot", meta.ID, "err", err)
		msgs = []model.Message{}
	}
	state, err := s.store.EnsureReadState(meta.ID)
	if err != nil {
		s.logger.Warn("load read state failed", "bot", meta.ID, "err", err)
		state = model.ReadState{}
	}
	if state.LastReadMessageID != nil && cursorIndex(msgs, state.LastReadMessageID) == -2 {
		s.logger.Warn("read cursor not found in timeline; unread treated as 0", "bot", meta.ID)
	}
	unread := unreadCount(msgs, state.LastReadMessageID)
	var last *model.Message
	if len(msgs) > 0 {
		copied := msgs[len(msgs)-1]
		last = &copied
	}
	viewMeta := meta
	viewMeta.Avatar = string(model.EffectiveAvatar(meta.ID, meta.Avatar))
	return model.Bot{
		BotMeta:           viewMeta,
		Status:            s.currentStatus(meta).Status,
		LastMessage:       last,
		UnreadCount:       unread,
		LastReadMessageID: state.LastReadMessageID,
	}
}

// ListBots returns every Bot with cached live status, unread fields and last message.
func (s *Service) ListBots(ctx context.Context) (model.ListBotsResult, error) {
	metas, err := s.store.ListMeta()
	if err != nil {
		return model.ListBotsResult{}, err
	}
	bots := make([]model.Bot, 0, len(metas))
	for _, meta := range metas {
		bots = append(bots, s.buildView(meta))
	}
	return model.ListBotsResult{Bots: bots}, nil
}

// GetBot returns one Bot by id or unique name.
func (s *Service) GetBot(ctx context.Context, ref string) (model.BotResult, error) {
	meta, err := s.resolveBot(ref)
	if err != nil {
		return model.BotResult{}, err
	}
	return model.BotResult{Bot: s.buildView(meta)}, nil
}

// GetConfig returns the daemon's effective read-only configuration.
func (s *Service) GetConfig(ctx context.Context) (model.ConfigResult, error) {
	return model.ConfigResult{
		DefaultAgent:  s.agent,
		WorkspaceRoot: s.workspaceRoot,
		DataDir:       s.store.DataDir(),
	}, nil
}

// SuggestBot proposes side-effect-free name, color, avatar and workspace path.
func (s *Service) SuggestBot(ctx context.Context, color string) (model.SuggestBotResult, error) {
	name, err := s.uniqueNameLocked(randomNameBase())
	if err != nil {
		return model.SuggestBotResult{}, err
	}
	finalColor := ""
	if strings.TrimSpace(color) != "" {
		finalColor, err = normalizeColor(color)
		if err != nil {
			return model.SuggestBotResult{}, err
		}
	} else {
		finalColor, err = s.pickColorLocked()
		if err != nil {
			return model.SuggestBotResult{}, err
		}
	}
	workspace := filepath.Join(s.workspaceRoot, name)
	if !withinRoot(s.workspaceRoot, workspace) {
		return model.SuggestBotResult{}, fmt.Errorf("workspace %s escapes root %s", workspace, s.workspaceRoot)
	}
	return model.SuggestBotResult{Name: name, Color: finalColor, Avatar: randomAvatar(), Workspace: workspace}, nil
}

// CreateBot allocates unique name/color/avatar, creates workspace, launches hc
// terminal via official terminal.run, persists meta/read state and publishes bot.created.
func (s *Service) CreateBot(ctx context.Context, name, color, avatar string) (model.BotResult, error) {
	s.lifecycleMu.Lock()
	defer s.lifecycleMu.Unlock()

	base := strings.TrimSpace(name)
	if base != "" && !ValidBotName(base) {
		return model.BotResult{}, invalidBotName("invalid bot name " + name + ": use [a-z0-9][a-z0-9_-]{0,31}")
	}
	if base == "" {
		base = randomNameBase()
	}
	finalName, err := s.uniqueNameLocked(base)
	if err != nil {
		return model.BotResult{}, err
	}
	finalColor := ""
	if strings.TrimSpace(color) != "" {
		finalColor, err = normalizeColor(color)
		if err != nil {
			return model.BotResult{}, err
		}
	} else {
		finalColor, err = s.pickColorLocked()
		if err != nil {
			return model.BotResult{}, err
		}
	}
	if avatar != "" && !model.ValidAvatar(avatar) {
		return model.BotResult{}, invalidParams("invalid avatar: expected blob-0..blob-4")
	}
	id, err := s.newBotIDLocked()
	if err != nil {
		return model.BotResult{}, err
	}
	if avatar == "" {
		avatar = string(model.DeriveAvatar(id))
	}
	workspace := filepath.Join(s.workspaceRoot, finalName)
	if !withinRoot(s.workspaceRoot, workspace) {
		return model.BotResult{}, fmt.Errorf("workspace %s escapes root %s", workspace, s.workspaceRoot)
	}
	if err := os.MkdirAll(workspace, 0o755); err != nil {
		return model.BotResult{}, fmt.Errorf("create workspace: %w", err)
	}
	meta := model.BotMeta{
		ID:        id,
		Name:      finalName,
		Color:     finalColor,
		Avatar:    avatar,
		Workspace: workspace,
		Agent:     s.agent,
		CreatedAt: model.NowTimestamp(),
	}
	updated, terminal, err := s.launchTerminal(ctx, meta)
	if err != nil {
		_ = os.RemoveAll(workspace)
		return model.BotResult{}, model.NewError(model.CodeHCFailed, model.KindHCFailed, "hc terminal.run failed: "+err.Error())
	}
	meta = updated
	if err := s.store.SaveMeta(meta); err != nil {
		_, _ = s.hc.Kill(ctx, terminal.Address)
		_ = s.hc.Remove(ctx, terminal.Address)
		_ = os.RemoveAll(workspace)
		return model.BotResult{}, fmt.Errorf("save meta: %w", err)
	}
	if _, err := s.store.EnsureReadState(id); err != nil {
		s.logger.Warn("create read state failed", "bot", id, "err", err)
	}
	statusVal := statusValueFromTerminal(terminal)
	s.updateStatus(id, statusVal, false)
	bot := s.buildView(meta)
	s.hub.Publish(model.Event{Type: model.EventBotCreated, TS: model.NowTimestamp(), Bot: &bot})
	s.logger.Info("created bot", "bot", id, "name", finalName, "ref", meta.TerminalRef)
	return model.BotResult{Bot: bot}, nil
}

func (s *Service) newBotIDLocked() (string, error) {
	for i := 0; i < 32; i++ {
		id := model.NewID("b")
		if !model.ValidBotID(id) {
			continue
		}
		if _, err := s.store.GetMeta(id); errors.Is(err, store.ErrNotFound) {
			return id, nil
		} else if err != nil {
			return "", err
		}
	}
	return "", errors.New("unable to allocate unique bot id")
}

// DeleteBot stops/removes the hc terminal, deletes the record directory
// (including read.json/attachments) and the workspace (only when inside root).
func (s *Service) DeleteBot(ctx context.Context, ref string) (model.DeleteBotResult, error) {
	initial, err := s.resolveBot(ref)
	if err != nil {
		return model.DeleteBotResult{}, err
	}
	s.lifecycleMu.Lock()
	defer s.lifecycleMu.Unlock()
	lock := s.botLock(initial.ID)
	lock.Lock()
	defer lock.Unlock()

	meta, err := s.resolveBot(ref)
	if err != nil {
		return model.DeleteBotResult{}, err
	}
	if meta.TerminalRef != "" {
		if _, err := s.hc.Kill(ctx, meta.TerminalRef); err != nil {
			s.logger.Warn("hc terminal.kill failed during delete", "bot", meta.ID, "ref", meta.TerminalRef, "err", err)
		}
		if err := s.hc.Remove(ctx, meta.TerminalRef); err != nil {
			s.logger.Warn("hc terminal.rm failed during delete", "bot", meta.ID, "ref", meta.TerminalRef, "err", err)
		}
	}
	if err := s.store.DeleteBotDir(meta.ID); err != nil {
		return model.DeleteBotResult{}, fmt.Errorf("delete bot record: %w", err)
	}
	workspace := meta.Workspace
	if workspace == "" {
		workspace = filepath.Join(s.workspaceRoot, meta.Name)
	}
	if withinRoot(s.workspaceRoot, workspace) {
		if err := os.RemoveAll(workspace); err != nil {
			s.logger.Warn("delete workspace failed", "bot", meta.ID, "workspace", workspace, "err", err)
		}
	} else {
		s.logger.Warn("skip workspace delete outside root", "bot", meta.ID, "workspace", workspace, "root", s.workspaceRoot)
	}
	s.removeStatus(meta.ID)
	s.hub.Publish(model.Event{Type: model.EventBotDeleted, TS: model.NowTimestamp(), BotID: meta.ID})
	s.logger.Info("deleted bot", "bot", meta.ID)
	return model.DeleteBotResult{Deleted: true, ID: meta.ID}, nil
}
