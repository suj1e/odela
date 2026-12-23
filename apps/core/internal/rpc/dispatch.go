package rpc

import (
	"context"
	"encoding/json"

	"github.com/suj1e/odela/apps/core/internal/model"
)

func (c *conn) fail(err error) *model.Error {
	if appErr, ok := model.AsError(err); ok {
		return appErr
	}
	c.server.logger.Error("rpc internal error", "err", err)
	return model.NewError(model.CodeInternalError, model.KindInternalError, err.Error())
}

func (c *conn) dispatch(ctx context.Context, method string, raw json.RawMessage) (any, *model.Error) {
	switch method {
	case "bots.list":
		var p struct{}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		res, err := c.server.svc.ListBots(ctx)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "bots.get":
		var p struct {
			ID string `json:"id"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.ID == "" {
			return nil, invalidParams("id is required")
		}
		res, err := c.server.svc.GetBot(ctx, p.ID)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "bots.create":
		var p struct {
			Name  string `json:"name"`
			Color string `json:"color"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		res, err := c.server.svc.CreateBot(ctx, p.Name, p.Color)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "bots.suggest":
		var p struct {
			Color string `json:"color"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		res, err := c.server.svc.SuggestBot(ctx, p.Color)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "config.get":
		var p struct{}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		res, err := c.server.svc.GetConfig(ctx)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "bots.delete":
		var p struct {
			ID string `json:"id"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.ID == "" {
			return nil, invalidParams("id is required")
		}
		res, err := c.server.svc.DeleteBot(ctx, p.ID)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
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
	case "messages.sendToBot":
		var p struct {
			BotID string `json:"botId"`
			Text  string `json:"text"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.BotID == "" {
			return nil, invalidParams("botId is required")
		}
		res, err := c.server.svc.SendToBot(ctx, p.BotID, p.Text)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "messages.sendToUser":
		var p struct {
			BotID string `json:"botId"`
			Text  string `json:"text"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.BotID == "" {
			return nil, invalidParams("botId is required")
		}
		res, err := c.server.svc.SendToUser(ctx, p.BotID, p.Text)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "messages.askUser":
		var p struct {
			BotID   string   `json:"botId"`
			Text    string   `json:"text"`
			Options []string `json:"options"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.BotID == "" {
			return nil, invalidParams("botId is required")
		}
		res, err := c.server.svc.AskUser(ctx, p.BotID, p.Text, p.Options)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "messages.answer":
		var p struct {
			BotID     string `json:"botId"`
			MessageID string `json:"messageId"`
			Text      string `json:"text"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.BotID == "" {
			return nil, invalidParams("botId is required")
		}
		res, err := c.server.svc.Answer(ctx, p.BotID, p.MessageID, p.Text)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "events.subscribe":
		var p struct{}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		return c.subscribe()
	default:
		return nil, model.NewError(model.CodeMethodNotFound, model.KindMethodNotFound, "method not found: "+method)
	}
}

func invalidParams(message string) *model.Error {
	return model.NewError(model.CodeInvalidParams, model.KindInvalidParams, message)
}
