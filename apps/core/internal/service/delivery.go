package service

import (
	"context"
	"errors"

	"github.com/suj1e/odela/apps/core/internal/model"
)

// deliverToBot runs hc send and, on failure, appends and publishes a
// visible system notice instead of failing silently.
func (s *Service) deliverToBot(ctx context.Context, meta model.BotMeta, text string) (bool, *model.Message, error) {
	var sendErr error
	if meta.TerminalRef == "" {
		sendErr = errors.New("bot 终端未运行")
	} else {
		sendErr = s.hc.Send(ctx, meta.TerminalRef, text)
	}
	if sendErr == nil {
		return true, nil, nil
	}
	s.logger.Warn("hc send failed", "bot", meta.ID, "err", sendErr)
	notice := model.Message{
		ID:   model.NewID("m"),
		TS:   model.NowTimestamp(),
		Role: model.RoleSystem,
		Kind: model.KindText,
		Text: truncateRunes("发送失败："+sendErr.Error(), maxNoticeRunes),
	}
	if err := s.appendAndPublishLocked(meta.ID, notice, ""); err != nil {
		return false, nil, err
	}
	return false, &notice, nil
}
