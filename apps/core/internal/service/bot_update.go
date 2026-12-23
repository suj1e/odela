package service

import (
	"context"
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/model"
)

// BotUpdate carries optional editable Bot fields; nil means untouched.
type BotUpdate struct {
	Name   *string
	Color  *string
	Avatar *string
}

// UpdateBot edits only meta name/color/avatar; workspace, id, terminal and agent stay unchanged.
func (s *Service) UpdateBot(ctx context.Context, ref string, patch BotUpdate) (model.BotResult, error) {
	if patch.Name == nil && patch.Color == nil && patch.Avatar == nil {
		return model.BotResult{}, invalidParams("at least one of name, color or avatar is required")
	}
	initial, err := s.resolveBot(ref)
	if err != nil {
		return model.BotResult{}, err
	}
	s.lifecycleMu.Lock()
	defer s.lifecycleMu.Unlock()
	lock := s.botLock(initial.ID)
	lock.Lock()
	defer lock.Unlock()
	meta, err := s.resolveBot(ref)
	if err != nil {
		return model.BotResult{}, err
	}
	if patch.Name != nil {
		name := strings.TrimSpace(*patch.Name)
		if !ValidBotName(name) {
			return model.BotResult{}, invalidBotName("invalid bot name " + *patch.Name + ": use [a-z0-9][a-z0-9_-]{0,31}")
		}
		metas, listErr := s.store.ListMeta()
		if listErr != nil {
			return model.BotResult{}, listErr
		}
		for _, other := range metas {
			if other.ID != meta.ID && other.Name == name {
				return model.BotResult{}, invalidParams("bot name already taken: " + name)
			}
		}
		meta.Name = name
	}
	if patch.Color != nil {
		color, colorErr := normalizeColor(*patch.Color)
		if colorErr != nil {
			return model.BotResult{}, colorErr
		}
		meta.Color = color
	}
	if patch.Avatar != nil {
		if !model.ValidAvatar(*patch.Avatar) {
			return model.BotResult{}, invalidParams("invalid avatar: expected blob-0..blob-4")
		}
		meta.Avatar = *patch.Avatar
	}
	if err := s.store.SaveMeta(meta); err != nil {
		return model.BotResult{}, fmt.Errorf("save meta: %w", err)
	}
	bot := s.buildView(meta)
	s.hub.Publish(model.Event{Type: model.EventBotUpdated, TS: model.NowTimestamp(), Bot: &bot})
	return model.BotResult{Bot: bot}, nil
}
