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

// appendBotMessageAndUnreadLocked appends a role=bot message, publishes
// message.created first, then bot.unread when the unread count changed.
func (s *Service) appendBotMessageAndUnreadLocked(meta model.BotMeta, msg model.Message) error {
	before, err := s.store.ReadMessages(meta.ID)
	if err != nil {
		return err
	}
	state, err := s.store.EnsureReadState(meta.ID)
	if err != nil {
		return err
	}
	oldCount := unreadCount(before, state.LastReadMessageID)
	if err := s.appendAndPublishLocked(meta.ID, msg, ""); err != nil {
		return err
	}
	after := append(append([]model.Message{}, before...), msg)
	newCount := unreadCount(after, state.LastReadMessageID)
	if newCount != oldCount {
		s.publishUnread(meta.ID, state.LastReadMessageID, newCount)
	}
	return nil
}

// SendToBot records the user message then sends it to the Bot via hc send.
func (s *Service) SendToBot(ctx context.Context, botID, text string, attachmentIDs []string) (model.SendToBotResult, error) {
	if err := requireTextOrAttachments(text, attachmentIDs); err != nil {
		return model.SendToBotResult{}, err
	}
	var result model.SendToBotResult
	err := s.withBot(botID, func(meta model.BotMeta) error {
		atts, err := s.validateAttachmentRefs(meta, attachmentIDs)
		if err != nil {
			return err
		}
		msg := model.Message{
			ID:          model.NewID("m"),
			TS:          model.NowTimestamp(),
			Role:        model.RoleUser,
			Kind:        model.KindText,
			Text:        text,
			Attachments: atts,
		}
		if err := s.appendAndPublishLocked(meta.ID, msg, ""); err != nil {
			return err
		}
		deliverText := attachmentDeliveryText(text, atts, meta.ID, s.store.DataDir())
		delivered, notice, err := s.deliverToBot(ctx, meta, deliverText)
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

// SendToUser records a Bot-authored message and pushes message.created then bot.unread.
func (s *Service) SendToUser(ctx context.Context, botID, text string, attachmentIDs []string) (model.MessageResult, error) {
	if err := requireTextOrAttachments(text, attachmentIDs); err != nil {
		return model.MessageResult{}, err
	}
	var result model.MessageResult
	err := s.withBot(botID, func(meta model.BotMeta) error {
		atts, err := s.validateAttachmentRefs(meta, attachmentIDs)
		if err != nil {
			return err
		}
		msg := model.Message{
			ID:          model.NewID("m"),
			TS:          model.NowTimestamp(),
			Role:        model.RoleBot,
			Kind:        model.KindText,
			Text:        text,
			Attachments: atts,
		}
		if err := s.appendBotMessageAndUnreadLocked(meta, msg); err != nil {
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

// AskUser records a question card message (kind=question, answered=false, text required).
func (s *Service) AskUser(ctx context.Context, botID, text string, options, attachmentIDs []string) (model.MessageResult, error) {
	if err := requireText(text); err != nil {
		return model.MessageResult{}, err
	}
	opts, err := normalizeOptions(options)
	if err != nil {
		return model.MessageResult{}, err
	}
	var result model.MessageResult
	err = s.withBot(botID, func(meta model.BotMeta) error {
		atts, err := s.validateAttachmentRefs(meta, attachmentIDs)
		if err != nil {
			return err
		}
		answered := false
		msg := model.Message{
			ID:          model.NewID("m"),
			TS:          model.NowTimestamp(),
			Role:        model.RoleBot,
			Kind:        model.KindQuestion,
			Text:        text,
			Options:     opts,
			Answered:    &answered,
			Attachments: atts,
		}
		if err := s.appendBotMessageAndUnreadLocked(meta, msg); err != nil {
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
func (s *Service) Answer(ctx context.Context, botID, messageID, text string, attachmentIDs []string) (model.AnswerResult, error) {
	if strings.TrimSpace(messageID) == "" {
		return model.AnswerResult{}, invalidParams("messageId is required")
	}
	if err := requireTextOrAttachments(text, attachmentIDs); err != nil {
		return model.AnswerResult{}, err
	}
	var result model.AnswerResult
	err := s.withBot(botID, func(meta model.BotMeta) error {
		atts, err := s.validateAttachmentRefs(meta, attachmentIDs)
		if err != nil {
			return err
		}
		question, err := s.store.MarkQuestionAnswered(meta.ID, messageID)
		if err != nil {
			switch {
			case errors.Is(err, store.ErrMessageNotFound):
				return messageNotFound(messageID)
			case errors.Is(err, store.ErrNotQuestion):
				return model.NewError(model.CodeNotAQuestion, model.KindNotAQuestion, "message is not a question: "+messageID)
			case errors.Is(err, store.ErrAlreadyAnswered):
				return model.NewError(model.CodeQuestionAnswered, model.KindQuestionAnswered, "question already answered: "+messageID)
			default:
				return err
			}
		}
		answer := model.Message{
			ID:          model.NewID("m"),
			TS:          model.NowTimestamp(),
			Role:        model.RoleUser,
			Kind:        model.KindText,
			Text:        text,
			Attachments: atts,
		}
		if err := s.appendAndPublishLocked(meta.ID, answer, question.ID); err != nil {
			return err
		}
		deliverText := attachmentDeliveryText(text, atts, meta.ID, s.store.DataDir())
		delivered, notice, err := s.deliverToBot(ctx, meta, deliverText)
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
