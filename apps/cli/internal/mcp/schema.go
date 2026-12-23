package mcp

type toolDefinition struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
}

const (
	botRefPattern   = `^[a-z0-9][a-z0-9_-]{0,31}$`
	colorPattern    = `^#[0-9a-f]{6}$`
	messageIDFormat = `^m_[0-9a-f]{12}$`
	nonEmptyPattern = `\S`
)

var avatarValues = []any{"blob-0", "blob-1", "blob-2", "blob-3", "blob-4"}

func avatarProp(desc string) map[string]any {
	return map[string]any{"type": "string", "enum": avatarValues, "description": desc}
}

func attachmentPathListProp(desc string) map[string]any {
	return map[string]any{
		"type":        "array",
		"minItems":    1,
		"maxItems":    10,
		"items":       map[string]any{"type": "string", "minLength": 1},
		"description": desc,
	}
}

func stringProp(desc string) map[string]any {
	return map[string]any{"type": "string", "description": desc}
}

func botRefProp(desc string) map[string]any {
	return map[string]any{"type": "string", "pattern": botRefPattern, "description": desc}
}

func nonEmptyTextProp(desc string) map[string]any {
	return map[string]any{"type": "string", "minLength": 1, "pattern": nonEmptyPattern, "description": desc}
}

func objectSchema(props map[string]any, required ...string) map[string]any {
	schema := map[string]any{
		"type":                 "object",
		"properties":           props,
		"additionalProperties": false,
	}
	if len(required) > 0 {
		schema["required"] = required
	}
	return schema
}

func toolDefinitions() []toolDefinition {
	return []toolDefinition{
		{
			Name:        "list_bots",
			Description: "列出所有 Bot 及其基本信息与最近消息摘要。",
			InputSchema: objectSchema(map[string]any{}),
		},
		{
			Name:        "get_bot",
			Description: "查看单个 Bot 的详情（含最近消息摘要）。",
			InputSchema: objectSchema(map[string]any{
				"bot": botRefProp("Bot id 或唯一名称（由 daemon 解析）"),
			}, "bot"),
		},
		{
			Name:        "create_bot",
			Description: "新建 Bot：缺省随机名字与配色，创建目录并经 hc 拉起终端。",
			InputSchema: objectSchema(map[string]any{
				"name":   map[string]any{"type": "string", "pattern": botRefPattern, "description": "可选；Bot 名称，缺省随机生成"},
				"color":  map[string]any{"type": "string", "pattern": colorPattern, "description": "可选；#rrggbb 配色"},
				"avatar": avatarProp("可选；头像 blob-0..blob-4，缺省按 id 派生"),
			}),
		},
		{
			Name:        "delete_bot",
			Description: "删除 Bot：停止终端并删除记录与工作目录。",
			InputSchema: objectSchema(map[string]any{
				"bot": botRefProp("要删除的 Bot id 或唯一名称"),
			}, "bot"),
		},
		{
			Name:        "get_messages",
			Description: "读取消息时间线。bot 省略时用 ODELA_BOT_ID 自动归属。",
			InputSchema: objectSchema(map[string]any{
				"bot":   botRefProp("可选；Bot id 或唯一名称，省略时取 ODELA_BOT_ID"),
				"after": map[string]any{"type": "string", "pattern": messageIDFormat, "description": "可选；只返回该消息 id 之后的消息；游标不存在时返回空数组"},
				"limit": map[string]any{"type": "integer", "minimum": 1, "maximum": 1000, "default": 200, "description": "可选；最多返回条数，默认 200"},
			}),
		},
		{
			Name:        "send_to_bot",
			Description: "以用户/外部 agent 身份给 Bot 发消息：写入时间线并经 hc send 送达 Bot。",
			InputSchema: objectSchema(map[string]any{
				"bot":  botRefProp("目标 Bot id 或唯一名称"),
				"text": stringProp("消息内容（非空）"),
			}, "bot"),
		},
		{
			Name:        "send_to_user",
			Description: "Bot 侧向用户回报消息：写入时间线并推送给客户端，可带本机路径附件。bot 省略时用 ODELA_BOT_ID 自动归属。",
			InputSchema: objectSchema(map[string]any{
				"text":        stringProp("要回报给用户的文本；attachments 非空时可为空"),
				"attachments": attachmentPathListProp("可选；本机文件路径列表（最多 10 个），由 odela 导入为附件"),
				"bot":         botRefProp("可选；Bot id 或唯一名称，省略时取 ODELA_BOT_ID"),
			}),
		},
		{
			Name:        "ask_user",
			Description: "Bot 侧向用户提问（QuestionCard）：写入 kind=question 消息并推送，可带本机路径附件。bot 省略时用 ODELA_BOT_ID 自动归属。",
			InputSchema: objectSchema(map[string]any{
				"question": nonEmptyTextProp("要问用户的问题"),
				"options": map[string]any{
					"type":        "array",
					"maxItems":    20,
					"items":       nonEmptyTextProp("非空字符串选项"),
					"description": "可选；预设选项列表（非空字符串，最多 20 项）",
				},
				"attachments": attachmentPathListProp("可选；本机文件路径列表（最多 10 个），由 odela 导入为附件"),
				"bot":         botRefProp("可选；Bot id 或唯一名称，省略时取 ODELA_BOT_ID"),
			}, "question"),
		},
	}
}
