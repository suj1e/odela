package store

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"github.com/suj1e/odela/apps/core/internal/model"
)

// AppendMessage appends one compact JSON line to messages.jsonl.
func (s *Store) AppendMessage(botID string, msg model.Message) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	path, err := s.messagesPath(botID)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	line, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return err
	}
	if _, err := f.Write(append(line, '\n')); err != nil {
		_ = f.Close()
		return err
	}
	return f.Close()
}

// ReadMessages returns valid messages in file order, skipping corrupt lines.
func (s *Store) ReadMessages(botID string) ([]model.Message, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.readMessagesUnlocked(botID)
}

func (s *Store) readMessagesUnlocked(botID string) ([]model.Message, error) {
	path, err := s.messagesPath(botID)
	if err != nil {
		return nil, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return []model.Message{}, nil
		}
		return nil, err
	}
	rawLines := bytes.Split(data, []byte("\n"))
	out := make([]model.Message, 0, len(rawLines))
	for i, raw := range rawLines {
		line := bytes.TrimSpace(raw)
		if len(line) == 0 {
			continue
		}
		msg, ok := decodeMessage(line)
		if !ok {
			s.logger.Warn("skipping corrupt message line", "bot", botID, "line", i+1)
			continue
		}
		out = append(out, msg)
	}
	return out, nil
}

// MarkQuestionAnswered atomically writes answered=true for one question row.
func (s *Store) MarkQuestionAnswered(botID, messageID string) (model.Message, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	path, err := s.messagesPath(botID)
	if err != nil {
		return model.Message{}, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return model.Message{}, ErrMessageNotFound
		}
		return model.Message{}, err
	}
	lines := bytes.Split(data, []byte("\n"))
	target := -1
	var updated model.Message
	for i, raw := range lines {
		trimmed := bytes.TrimSpace(raw)
		if len(trimmed) == 0 {
			continue
		}
		msg, ok := decodeMessage(trimmed)
		if !ok || msg.ID != messageID {
			continue
		}
		if msg.Kind != model.KindQuestion {
			return model.Message{}, ErrNotQuestion
		}
		if msg.Answered != nil && *msg.Answered {
			return model.Message{}, ErrAlreadyAnswered
		}
		answered := true
		msg.Answered = &answered
		updated = msg
		target = i
		break
	}
	if target < 0 {
		return model.Message{}, ErrMessageNotFound
	}
	encoded, err := json.Marshal(updated)
	if err != nil {
		return model.Message{}, err
	}
	lines[target] = encoded
	if err := writeFileAtomic(path, bytes.Join(lines, []byte("\n"))); err != nil {
		return model.Message{}, fmt.Errorf("rewrite messages: %w", err)
	}
	return updated, nil
}

func decodeMessage(line []byte) (model.Message, bool) {
	var msg model.Message
	if err := json.Unmarshal(line, &msg); err != nil {
		return model.Message{}, false
	}
	if msg.ID == "" || msg.TS == "" {
		return model.Message{}, false
	}
	if msg.Text == "" && len(msg.Attachments) == 0 {
		return model.Message{}, false
	}
	if len(msg.Attachments) > model.MaxAttachmentsPerMessage {
		return model.Message{}, false
	}
	seen := make(map[string]struct{}, len(msg.Attachments))
	for _, att := range msg.Attachments {
		if !model.ValidAttachment(att) {
			return model.Message{}, false
		}
		if _, dup := seen[att.ID]; dup {
			return model.Message{}, false
		}
		seen[att.ID] = struct{}{}
	}
	switch msg.Role {
	case model.RoleUser, model.RoleBot, model.RoleSystem:
	default:
		return model.Message{}, false
	}
	switch msg.Kind {
	case model.KindText:
		if len(msg.Options) > 0 || msg.Answered != nil {
			return model.Message{}, false
		}
	case model.KindQuestion:
		if msg.Role != model.RoleBot {
			return model.Message{}, false
		}
		if msg.Answered == nil {
			answered := false
			msg.Answered = &answered
		}
	default:
		return model.Message{}, false
	}
	return msg, true
}
