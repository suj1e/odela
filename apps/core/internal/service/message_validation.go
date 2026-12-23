package service

import (
	"strings"

	"github.com/suj1e/odela/apps/core/internal/model"
)

func requireText(text string) error {
	if strings.TrimSpace(text) == "" {
		return invalidParams("text is required")
	}
	return nil
}

func requireTextOrAttachments(text string, attachmentIDs []string) error {
	if strings.TrimSpace(text) == "" && len(attachmentIDs) == 0 {
		return invalidParams("text is required when there are no attachments")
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
