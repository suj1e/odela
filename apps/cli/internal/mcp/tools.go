package mcp

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/suj1e/odela/apps/cli/internal/attach"
)

type getBotInput struct {
	Bot string `json:"bot"`
}

type createBotInput struct {
	Name   string `json:"name"`
	Color  string `json:"color"`
	Avatar string `json:"avatar"`
}

type deleteBotInput struct {
	Bot string `json:"bot"`
}

type getMessagesInput struct {
	Bot   string `json:"bot"`
	After string `json:"after"`
	Limit *int   `json:"limit"`
}

type sendToBotInput struct {
	Bot  string `json:"bot"`
	Text string `json:"text"`
}

type sendToUserInput struct {
	Bot         string   `json:"bot"`
	Text        string   `json:"text"`
	Attachments []string `json:"attachments"`
}

type askUserInput struct {
	Bot         string   `json:"bot"`
	Question    string   `json:"question"`
	Options     []string `json:"options"`
	Attachments []string `json:"attachments"`
}

// registerTools 用显式契约 schema + 官方 AddTool 注册 8 个工具（自动校验参数）。
func (s *Server) registerTools() {
	for _, def := range toolDefinitions() {
		tool := &sdk.Tool{Name: def.Name, Description: def.Description, InputSchema: def.InputSchema}
		switch def.Name {
		case "list_bots":
			sdk.AddTool(s.sdk, tool, s.handleListBots)
		case "get_bot":
			sdk.AddTool(s.sdk, tool, s.handleGetBot)
		case "create_bot":
			sdk.AddTool(s.sdk, tool, s.handleCreateBot)
		case "delete_bot":
			sdk.AddTool(s.sdk, tool, s.handleDeleteBot)
		case "get_messages":
			sdk.AddTool(s.sdk, tool, s.handleGetMessages)
		case "send_to_bot":
			sdk.AddTool(s.sdk, tool, s.handleSendToBot)
		case "send_to_user":
			sdk.AddTool(s.sdk, tool, s.handleSendToUser)
		case "ask_user":
			sdk.AddTool(s.sdk, tool, s.handleAskUser)
		}
	}
}

func (s *Server) handleListBots(ctx context.Context, _ *sdk.CallToolRequest, _ struct{}) (*sdk.CallToolResult, any, error) {
	return s.invoke(ctx, "bots.list", map[string]any{})
}

func (s *Server) handleGetBot(ctx context.Context, _ *sdk.CallToolRequest, in getBotInput) (*sdk.CallToolResult, any, error) {
	if err := requireBot(in.Bot); err != nil {
		return nil, nil, err
	}
	return s.invoke(ctx, "bots.get", map[string]any{"id": in.Bot})
}

func (s *Server) handleCreateBot(ctx context.Context, _ *sdk.CallToolRequest, in createBotInput) (*sdk.CallToolResult, any, error) {
	params := map[string]any{}
	if in.Name != "" {
		params["name"] = in.Name
	}
	if in.Color != "" {
		params["color"] = in.Color
	}
	if in.Avatar != "" {
		params["avatar"] = in.Avatar
	}
	return s.invoke(ctx, "bots.create", params)
}

func (s *Server) handleDeleteBot(ctx context.Context, _ *sdk.CallToolRequest, in deleteBotInput) (*sdk.CallToolResult, any, error) {
	if err := requireBot(in.Bot); err != nil {
		return nil, nil, err
	}
	return s.invoke(ctx, "bots.delete", map[string]any{"id": in.Bot})
}

func (s *Server) handleGetMessages(ctx context.Context, _ *sdk.CallToolRequest, in getMessagesInput) (*sdk.CallToolResult, any, error) {
	botID, err := s.resolveSenderBot(in.Bot)
	if err != nil {
		return nil, nil, err
	}
	params := map[string]any{"botId": botID}
	if in.After != "" {
		params["after"] = in.After
	}
	if in.Limit != nil {
		if *in.Limit <= 0 {
			return nil, nil, fmt.Errorf("limit 需为正整数")
		}
		params["limit"] = *in.Limit
	}
	return s.invoke(ctx, "messages.list", params)
}

func (s *Server) handleSendToBot(ctx context.Context, _ *sdk.CallToolRequest, in sendToBotInput) (*sdk.CallToolResult, any, error) {
	if err := requireBot(in.Bot); err != nil {
		return nil, nil, err
	}
	if strings.TrimSpace(in.Text) == "" {
		return nil, nil, fmt.Errorf("text 不能为空")
	}
	return s.invoke(ctx, "messages.sendToBot", map[string]any{"botId": in.Bot, "text": in.Text})
}

func (s *Server) handleSendToUser(ctx context.Context, _ *sdk.CallToolRequest, in sendToUserInput) (*sdk.CallToolResult, any, error) {
	botID, err := s.resolveSenderBot(in.Bot)
	if err != nil {
		return nil, nil, err
	}
	if strings.TrimSpace(in.Text) == "" && len(in.Attachments) == 0 {
		return nil, nil, fmt.Errorf("text 不能为空（未提供 attachments 时）")
	}
	ids, cleanup, err := attach.ImportPaths(ctx, s.client, botID, in.Attachments)
	if err != nil {
		return nil, nil, err
	}
	params := map[string]any{"botId": botID, "text": in.Text}
	if len(ids) > 0 {
		params["attachments"] = ids
	}
	res, out, err := s.invoke(ctx, "messages.sendToUser", params)
	if err != nil && len(ids) > 0 {
		cleanup()
	}
	return res, out, err
}

func (s *Server) handleAskUser(ctx context.Context, _ *sdk.CallToolRequest, in askUserInput) (*sdk.CallToolResult, any, error) {
	botID, err := s.resolveSenderBot(in.Bot)
	if err != nil {
		return nil, nil, err
	}
	if strings.TrimSpace(in.Question) == "" {
		return nil, nil, fmt.Errorf("question 不能为空")
	}
	ids, cleanup, err := attach.ImportPaths(ctx, s.client, botID, in.Attachments)
	if err != nil {
		return nil, nil, err
	}
	params := map[string]any{"botId": botID, "text": in.Question}
	if len(in.Options) > 0 {
		params["options"] = in.Options
	}
	if len(ids) > 0 {
		params["attachments"] = ids
	}
	res, out, err := s.invoke(ctx, "messages.askUser", params)
	if err != nil && len(ids) > 0 {
		cleanup()
	}
	return res, out, err
}

// invoke 调 daemon 并把结果 JSON 作为文本内容返回；错误由 SDK 包成 isError=true。
func (s *Server) invoke(ctx context.Context, method string, params any) (*sdk.CallToolResult, any, error) {
	var result json.RawMessage
	if err := s.client.Call(ctx, method, params, &result); err != nil {
		return nil, nil, err
	}
	text := "{}"
	if len(result) > 0 {
		text = string(result)
	}
	return &sdk.CallToolResult{
		Content: []sdk.Content{&sdk.TextContent{Text: text}},
	}, nil, nil
}

// resolveSenderBot 实现 Bot 侧自动归属：显式 bot 参数优先，否则用 ODELA_BOT_ID。
func (s *Server) resolveSenderBot(bot string) (string, error) {
	if bot != "" {
		return bot, nil
	}
	if s.defaultBotID != "" {
		return s.defaultBotID, nil
	}
	return "", fmt.Errorf("缺少 bot 参数，且未设置 ODELA_BOT_ID（Bot 内运行时会自动注入）")
}

func requireBot(bot string) error {
	if strings.TrimSpace(bot) == "" {
		return fmt.Errorf("缺少必填参数 bot")
	}
	return nil
}
