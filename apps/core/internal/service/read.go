package service

import (
	"context"
	"strings"

	"github.com/suj1e/odela/apps/core/internal/model"
)

func cursorIndex(msgs []model.Message, cursor *string) int {
	if cursor == nil {
		return -1
	}
	for i, msg := range msgs {
		if msg.ID == *cursor {
			return i
		}
	}
	return -2
}

// unreadCount counts role=bot messages after the read cursor. A nil cursor
// means nothing read yet (all bot messages unread). An unknown cursor is
// treated as all read (0) per contract.
func unreadCount(msgs []model.Message, cursor *string) int {
	idx := cursorIndex(msgs, cursor)
	if idx == -2 {
		return 0
	}
	count := 0
	for _, msg := range msgs[idx+1:] {
		if msg.Role == model.RoleBot {
			count++
		}
	}
	return count
}

func (s *Service) publishUnread(botID string, lastRead *string, count int) {
	var copied *string
	if lastRead != nil {
		v := *lastRead
		copied = &v
	}
	s.hub.Publish(model.Event{
		Type:              model.EventBotUnread,
		TS:                model.NowTimestamp(),
		BotID:             botID,
		UnreadCount:       count,
		LastReadMessageID: copied,
	})
}

func messageNotFound(id string) *model.Error {
	return model.NewError(model.CodeMessageNotFound, model.KindMessageNotFound, "message not found: "+id)
}

// MarkRead moves a Bot's read cursor forward (or to the latest message when
// upToMessageId is omitted) and publishes bot.unread on change.
func (s *Service) MarkRead(ctx context.Context, botID string, upToMessageID *string) (model.MarkReadResult, error) {
	if upToMessageID != nil && strings.TrimSpace(*upToMessageID) == "" {
		return model.MarkReadResult{}, invalidParams("upToMessageId must be non-empty")
	}
	var result model.MarkReadResult
	err := s.withBot(botID, func(meta model.BotMeta) error {
		msgs, err := s.store.ReadMessages(meta.ID)
		if err != nil {
			return err
		}
		state, err := s.store.EnsureReadState(meta.ID)
		if err != nil {
			return err
		}
		oldCount := unreadCount(msgs, state.LastReadMessageID)
		targetIdx := -1
		var targetID string
		if upToMessageID == nil {
			if len(msgs) > 0 {
				targetIdx = len(msgs) - 1
				targetID = msgs[targetIdx].ID
			}
		} else {
			wanted := *upToMessageID
			for i, msg := range msgs {
				if msg.ID == wanted {
					targetIdx = i
					targetID = msg.ID
					break
				}
			}
			if targetIdx < 0 {
				return messageNotFound(wanted)
			}
		}
		if targetIdx < 0 {
			result = model.MarkReadResult{BotID: meta.ID, LastReadMessageID: state.LastReadMessageID, UnreadCount: oldCount}
			return nil
		}
		curIdx := cursorIndex(msgs, state.LastReadMessageID)
		if curIdx == -2 {
			// Unknown cursor is treated as all-read; never move backwards.
			curIdx = len(msgs)
		}
		if targetIdx <= curIdx {
			result = model.MarkReadResult{BotID: meta.ID, LastReadMessageID: state.LastReadMessageID, UnreadCount: oldCount}
			return nil
		}
		newState := model.ReadState{LastReadMessageID: &targetID, UpdatedAt: model.NowTimestamp()}
		if err := s.store.SaveReadState(meta.ID, newState); err != nil {
			return err
		}
		newCount := unreadCount(msgs, newState.LastReadMessageID)
		result = model.MarkReadResult{BotID: meta.ID, LastReadMessageID: newState.LastReadMessageID, UnreadCount: newCount}
		if state.LastReadMessageID == nil || *state.LastReadMessageID != targetID || oldCount != newCount {
			s.publishUnread(meta.ID, newState.LastReadMessageID, newCount)
		}
		return nil
	})
	if err != nil {
		return model.MarkReadResult{}, err
	}
	return result, nil
}
