package rpc

import (
	"context"
	"encoding/json"

	"github.com/suj1e/odela/apps/core/internal/model"
	"github.com/suj1e/odela/apps/core/internal/service"
)

func (c *conn) fail(err error) *model.Error {
	if appErr, ok := model.AsError(err); ok {
		return appErr
	}
	c.server.logger.Error("rpc internal error", "err", err)
	return model.NewError(model.CodeInternalError, model.KindInternalError, err.Error())
}

func invalidParams(message string) *model.Error {
	return model.NewError(model.CodeInvalidParams, model.KindInvalidParams, message)
}

func (c *conn) dispatch(ctx context.Context, method string, raw json.RawMessage) (any, *model.Error) {
	switch method {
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
	case "bots.create":
		var p struct {
			Name   string `json:"name"`
			Color  string `json:"color"`
			Avatar string `json:"avatar"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		res, err := c.server.svc.CreateBot(ctx, p.Name, p.Color, p.Avatar)
		if err != nil {
			return nil, c.fail(err)
		}
		return res, nil
	case "bots.update":
		var p struct {
			ID     string  `json:"id"`
			Name   *string `json:"name"`
			Color  *string `json:"color"`
			Avatar *string `json:"avatar"`
		}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		if p.ID == "" {
			return nil, invalidParams("id is required")
		}
		res, err := c.server.svc.UpdateBot(ctx, p.ID, service.BotUpdate{Name: p.Name, Color: p.Color, Avatar: p.Avatar})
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
	case "events.subscribe":
		var p struct{}
		if err := decodeParams(raw, &p); err != nil {
			return nil, err
		}
		return c.subscribe()
	default:
		return c.dispatchData(ctx, method, raw)
	}
}
