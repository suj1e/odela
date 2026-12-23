package rpc

import (
	"context"
	"encoding/json"

	"github.com/suj1e/odela/apps/core/internal/model"
)

func (c *conn) dispatchData(ctx context.Context, method string, raw json.RawMessage) (any, *model.Error) {
	switch method {
	case "messages.list":
		var p struct {
			BotID string `json:"botId"`
			After string `json:"after"`
			Limit *int   `json:"limit"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.BotID == "" {
			return nil, invalidParams("botId is required")
		}
		res, err := c.server.svc.ListMessages(ctx, p.BotID, p.After, p.Limit)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "messages.markRead":
		var p struct {
			BotID         string  `json:"botId"`
			UpToMessageID *string `json:"upToMessageId"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.BotID == "" {
			return nil, invalidParams("botId is required")
		}
		res, err := c.server.svc.MarkRead(ctx, p.BotID, p.UpToMessageID)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "messages.context":
		var p struct {
			BotID     string `json:"botId"`
			MessageID string `json:"messageId"`
			Limit     *int   `json:"limit"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.BotID == "" {
			return nil, invalidParams("botId is required")
		}
		res, err := c.server.svc.MessagesContext(ctx, p.BotID, p.MessageID, p.Limit)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "messages.sendToBot":
		var p struct {
			BotID       string   `json:"botId"`
			Text        string   `json:"text"`
			Attachments []string `json:"attachments"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.BotID == "" {
			return nil, invalidParams("botId is required")
		}
		res, err := c.server.svc.SendToBot(ctx, p.BotID, p.Text, p.Attachments)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "messages.sendToUser":
		var p struct {
			BotID       string   `json:"botId"`
			Text        string   `json:"text"`
			Attachments []string `json:"attachments"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.BotID == "" {
			return nil, invalidParams("botId is required")
		}
		res, err := c.server.svc.SendToUser(ctx, p.BotID, p.Text, p.Attachments)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "messages.askUser":
		var p struct {
			BotID       string   `json:"botId"`
			Text        string   `json:"text"`
			Options     []string `json:"options"`
			Attachments []string `json:"attachments"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.BotID == "" {
			return nil, invalidParams("botId is required")
		}
		res, err := c.server.svc.AskUser(ctx, p.BotID, p.Text, p.Options, p.Attachments)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "messages.answer":
		var p struct {
			BotID       string   `json:"botId"`
			MessageID   string   `json:"messageId"`
			Text        string   `json:"text"`
			Attachments []string `json:"attachments"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.BotID == "" {
			return nil, invalidParams("botId is required")
		}
		res, err := c.server.svc.Answer(ctx, p.BotID, p.MessageID, p.Text, p.Attachments)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "search.query":
		var p struct {
			Query string `json:"query"`
			BotID string `json:"botId"`
			Limit *int   `json:"limit"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		res, err := c.server.svc.SearchQuery(ctx, p.Query, p.BotID, p.Limit)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "attachments.import":
		var p struct {
			BotID string `json:"botId"`
			Path  string `json:"path"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.BotID == "" {
			return nil, invalidParams("botId is required")
		}
		res, err := c.server.svc.ImportAttachment(ctx, p.BotID, p.Path)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "attachments.read":
		var p struct {
			BotID        string `json:"botId"`
			AttachmentID string `json:"attachmentId"`
			Offset       *int64 `json:"offset"`
			Limit        *int64 `json:"limit"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.BotID == "" {
			return nil, invalidParams("botId is required")
		}
		res, err := c.server.svc.ReadAttachment(ctx, p.BotID, p.AttachmentID, p.Offset, p.Limit)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "attachments.discard":
		var p struct {
			BotID        string `json:"botId"`
			AttachmentID string `json:"attachmentId"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.BotID == "" {
			return nil, invalidParams("botId is required")
		}
		res, err := c.server.svc.DiscardAttachment(ctx, p.BotID, p.AttachmentID)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	default:
		return nil, model.NewError(model.CodeMethodNotFound, model.KindMethodNotFound, "method not found: "+method)
	}
}
