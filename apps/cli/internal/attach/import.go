// Package attach 负责把本机路径附件导入 daemon 并取得附件 id，
// 供 CLI/MCP 在发消息前复用同一套 import/cleanup 流程。
package attach

import (
	"context"
	"encoding/json"
	"fmt"
	"path/filepath"

	"github.com/suj1e/odela/apps/cli/internal/rpc"
)

// MaxAttachments 是契约规定的单条消息附件上限。
const MaxAttachments = 10

type importResult struct {
	Attachment struct {
		ID string `json:"id"`
	} `json:"attachment"`
}

// ImportPaths 逐个调用 attachments.import 把本机路径转成附件 id。
// 任一失败会尽力 discard 已导入的附件；返回的 cleanup 也用于后续发送失败时回滚。
func ImportPaths(ctx context.Context, client *rpc.Client, botID string, paths []string) ([]string, func(), error) {
	cleanup := func() {}
	if len(paths) > MaxAttachments {
		return nil, cleanup, fmt.Errorf("最多支持 %d 个附件，当前 %d 个", MaxAttachments, len(paths))
	}
	var ids []string
	cleanup = func() { DiscardAll(ctx, client, botID, ids) }
	for _, path := range paths {
		abs, err := filepath.Abs(path)
		if err != nil {
			cleanup()
			return nil, func() {}, fmt.Errorf("无法解析附件路径 %q: %w", path, err)
		}
		var result importResult
		if err := client.Call(ctx, "attachments.import", map[string]any{"botId": botID, "path": abs}, &result); err != nil {
			cleanup()
			return nil, func() {}, fmt.Errorf("导入附件 %q 失败: %w", filepath.Base(path), err)
		}
		if result.Attachment.ID == "" {
			cleanup()
			return nil, func() {}, fmt.Errorf("导入附件 %q 失败: daemon 未返回附件 id", filepath.Base(path))
		}
		ids = append(ids, result.Attachment.ID)
	}
	if len(ids) == 0 {
		return nil, func() {}, nil
	}
	return ids, cleanup, nil
}

// DiscardAll 尽力丢弃附件（失败忽略，用于发送失败后的回滚清理）。
func DiscardAll(ctx context.Context, client *rpc.Client, botID string, ids []string) {
	for _, id := range ids {
		var result json.RawMessage
		_ = client.Call(ctx, "attachments.discard", map[string]any{"botId": botID, "attachmentId": id}, &result)
	}
}
