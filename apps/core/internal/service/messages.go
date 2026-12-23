package service

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/model"
	"github.com/suj1e/odela/apps/core/internal/store"
)

const (
	defaultMessageLimit = 200
	maxMessageLimit     = 1000
	maxAskOptions       = 20
	maxNoticeRunes      = 500
)

func requireText(text string) error {
	if strings.TrimSpace(text) == "" {
		return invalidParams("text is required")
	}
	return nil
}

func normalizeOptions(options []string) ([]string, error) {
	if len(options) == 0 {
		return nil, nil
	}
	if len(options) > maxAskOptions {
		return nil, invalidParams("options: at most 20 items")
	}
	out := make([]string, len(options))
	for i, option := range options {
		if strings.TrimSpace(option) == "" {
			return nil, invalidParams("options: items must be non-empty")
		}
		out[i] = option
	}
	return out, nil
}

func selectMessages(msgs []model.Message, after string, limit int) []model.Message {
	if after != "" {
		index := -1
		for i, msg := range msgs {
			if msg.ID == after {
				index = i
				break
			}
		}
		if index < 0 {
			return []model.Message{}
		}
		rest := msgs[index+1:]
		if len(rest) > limit {
			rest = rest[:limit]
		}
		return append([]model.Message{}, rest...)
	}
	if len(msgs) > limit {
		msgs = msgs[len(msgs)-limit:]
	}
	return append([]model.Message{}, msgs...)
}

// withBot resolves ref, takes the per-bot lock and re-checks existence so slow
// hc calls for one bot never block other bots or global listing.
func (s *Service) withBot(ref string, fn func(meta model.BotMeta) error) error {
	initial, err := s.resolveBot(ref)
	if err != nil {
		return err
	}
	lock := s.botLock(initial.ID)
	lock.Lock()
	defer lock.Unlock()
	meta, err := s.store.GetMeta(initial.ID)
	if errors.Is(err, store.ErrNotFound) || errors.Is(err, store.ErrInvalidBotID) {
		return botNotFound(ref)
	}
	if err != nil {
		return fmt.Errorf("load bot %s: %w", initial.ID, err)
	}
	return fn(meta)
}

// ListMessages returns the timeline page selected by after/limit.
// A nil limit means omitted (default 200); explicit limit must be 1..1000.
func (s *Service) ListMessages(ctx context.Context, botID, after string, limit *int) (model.ListMessagesResult, error) {
	lim := defaultMessageLimit
	if limit != nil {
		if *limit < 1 || *limit > maxMessageLimit {
			return model.ListMessagesResult{}, invalidParams("limit must be between 1 and 1000")
		}
		lim = *limit
	}
	var result model.ListMessagesResult
	err := s.withBot(botID, func(meta model.BotMeta) error {
		msgs, err := s.store.ReadMessages(meta.ID)
		if err != nil {
			return err
		}
		result = model.ListMessagesResult{Messages: selectMessages(msgs, after, lim)}
		return nil
	})
	if err != nil {
		return model.ListMessagesResult{}, err
	}
	return result, nil
}

func (s *Service) appendAndPublishLocked(botID string, msg model.Message, questionID string) error {
	if err := s.store.AppendMessage(botID, msg); err != nil {
		return err
	}
	copied := msg
	s.hub.Publish(model.Event{
		Type:       model.EventMessageCreated,
		TS:         model.NowTimestamp(),
		BotID:      botID,
		Message:    &copied,
		QuestionID: questionID,
	})
	return nil
}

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

// SendToBot records the user message then sends it to the Bot via hc send.
func (s *Service) SendToBot(ctx context.Context, botID, text string) (model.SendToBotResult, error) {
	if err := requireText(text); err != nil {
		return model.SendToBotResult{}, err
	}
	var result model.SendToBotResult
	err := s.withBot(botID, func(meta model.BotMeta) error {
		msg := model.Message{
			ID:   model.NewID("m"),
			TS:   model.NowTimestamp(),
			Role: model.RoleUser,
			Kind: model.KindText,
			Text: text,
		}
		if err := s.appendAndPublishLocked(meta.ID, msg, ""); err != nil {
			return err
		}
		delivered, notice, err := s.deliverToBot(ctx, meta, text)
		if err != nil {
			return err
		}
		result = model.SendToBotResult{Message: msg, Delivered: delivered, Notice: notice}
		return nil
	})
	if err != nil {
		return model.SendToBotResult{}, err
	}
	return result, nil
}

// SendToUser records a Bot-authored message and pushes it to subscribers.
func (s *Service) SendToUser(ctx context.Context, botID, text string) (model.MessageResult, error) {
	if err := requireText(text); err != nil {
		return model.MessageResult{}, err
	}
	var result model.MessageResult
	err := s.withBot(botID, func(meta model.BotMeta) error {
		msg := model.Message{
			ID:   model.NewID("m"),
			TS:   model.NowTimestamp(),
			Role: model.RoleBot,
			Kind: model.KindText,
			Text: text,
		}
		if err := s.appendAndPublishLocked(meta.ID, msg, ""); err != nil {
			return err
		}
		result = model.MessageResult{Message: msg}
		return nil
	})
	if err != nil {
		return model.MessageResult{}, err
	}
	return result, nil
}

// AskUser records a question card message (kind=question, answered=false).
func (s *Service) AskUser(ctx context.Context, botID, text string, options []string) (model.MessageResult, error) {
	if err := requireText(text); err != nil {
		return model.MessageResult{}, err
	}
	opts, err := normalizeOptions(options)
	if err != nil {
		return model.MessageResult{}, err
	}
	var result model.MessageResult
	err = s.withBot(botID, func(meta model.BotMeta) error {
		answered := false
		msg := model.Message{
			ID:       model.NewID("m"),
			TS:       model.NowTimestamp(),
			Role:     model.RoleBot,
			Kind:     model.KindQuestion,
			Text:     text,
			Options:  opts,
			Answered: &answered,
		}
		if err := s.appendAndPublishLocked(meta.ID, msg, ""); err != nil {
			return err
		}
		result = model.MessageResult{Message: msg}
		return nil
	})
	if err != nil {
		return model.MessageResult{}, err
	}
	return result, nil
}

// Answer marks a question answered, records the user's answer and hc sends it.
func (s *Service) Answer(ctx context.Context, botID, messageID, text string) (model.AnswerResult, error) {
	if strings.TrimSpace(messageID) == "" {
		return model.AnswerResult{}, invalidParams("messageId is required")
	}
	if err := requireText(text); err != nil {
		return model.AnswerResult{}, err
	}
	var result model.AnswerResult
	err := s.withBot(botID, func(meta model.BotMeta) error {
		question, err := s.store.MarkQuestionAnswered(meta.ID, messageID)
		if err != nil {
			switch {
			case errors.Is(err, store.ErrMessageNotFound):
				return model.NewError(model.CodeMessageNotFound, model.KindMessageNotFound, "message not found: "+messageID)
			case errors.Is(err, store.ErrNotQuestion):
				return model.NewError(model.CodeNotAQuestion, model.KindNotAQuestion, "message is not a question: "+messageID)
			case errors.Is(err, store.ErrAlreadyAnswered):
				return model.NewError(model.CodeQuestionAnswered, model.KindQuestionAnswered, "question already answered: "+messageID)
			default:
				return err
			}
		}
		answer := model.Message{
			ID:   model.NewID("m"),
			TS:   model.NowTimestamp(),
			Role: model.RoleUser,
			Kind: model.KindText,
			Text: text,
		}
		if err := s.appendAndPublishLocked(meta.ID, answer, question.ID); err != nil {
			return err
		}
		delivered, notice, err := s.deliverToBot(ctx, meta, text)
		if err != nil {
			return err
		}
		result = model.AnswerResult{Question: question, Message: answer, Delivered: delivered, Notice: notice}
		return nil
	})
	if err != nil {
		return model.AnswerResult{}, err
	}
	return result, nil
}
