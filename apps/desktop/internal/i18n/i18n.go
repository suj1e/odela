// Package i18n holds the desktop's interface language and its English
// catalog. Chinese source strings are the keys, so a missing translation
// falls back to the language the UI was written in rather than to a blank.
package i18n

import (
	"sync/atomic"
)

const (
	ZH = "zh"
	EN = "en"
)

var language atomic.Value

func init() {
	language.Store(ZH)
}

// SetLanguage switches the catalog. Unknown languages stay Chinese.
func SetLanguage(lang string) {
	if lang == EN {
		language.Store(EN)
		return
	}
	language.Store(ZH)
}

func Language() string {
	if lang, ok := language.Load().(string); ok {
		return lang
	}
	return ZH
}

// T returns zh in Chinese and en in English.
func T(zh, en string) string {
	if Language() == EN {
		return en
	}
	return zh
}

// L translates a catalog string. The source Chinese is the key; strings
// without an entry stay as written.
func L(zh string) string {
	if Language() != EN {
		return zh
	}
	if en, ok := english[zh]; ok {
		return en
	}
	return zh
}

var english = map[string]string{
	// Shell chrome.
	"设置":          "Settings",
	"未连接":         "Disconnected",
	"当前会话":        "Current session",
	"还没有空间":       "No spaces yet",
	"保存":          "Save",
	"聊天 pane 未注册": "Chat pane is not registered",
	"远程屏幕与 framebuffer 将在 M2 到达。": "Remote screen and framebuffer arrive in M2.",

	// Settings.
	"常规":   "General",
	"外观":   "Appearance",
	"提醒":   "Alerts",
	"本机":   "This machine",
	"更新":   "Updates",
	"设置分栏": "Settings navigation",
	"返回":   "Back",
	"语言":   "Language",
	"语言选择": "Language",
	"界面默认中文；切换后立即生效。": "Chinese is the default; changes apply immediately.",
	"主题":   "Theme",
	"主题选择": "Theme",
	"跟随系统": "System",
	"浅色":   "Light",
	"深色":   "Dark",
	"跟随系统会随操作系统的浅色 / 深色切换。": "System follows the operating system's light or dark appearance.",
	"强调色":   "Accent",
	"强调色选择": "Accent",
	"蓝色":    "Blue",
	"紫色":    "Purple",
	"绿色":    "Green",
	"橙色":    "Orange",
	"减少动效":  "Reduce motion",
	"关闭转场与流式动画，保留状态变化。": "Turn off transitions and streaming animation; state changes stay.",
	"减少动效开关": "Reduce motion",
	"文本缩放":   "Text size",
	"文本缩放滑块": "Text size",
	"应用于 chat、文件和设置里的正文。": "Applies to body text in chat, files and settings.",
	"通知只在应用不在前台时发送。":      "Notifications are sent only while the app is in the background.",
	"回合完成":               "Turn complete",
	"harness 完成一次回合时提醒。": "Notify when a harness finishes a turn.",
	"回合完成通知":             "Turn complete notifications",
	"需要审批":               "Approval needed",
	"工具调用等待你批准时提醒。":      "Notify when a tool call is waiting for your approval.",
	"需要审批通知":             "Approval notifications",
	"后台失败":               "Background failure",
	"后台会话或 core 出错时提醒。":  "Notify when a background session or core fails.",
	"后台失败通知":             "Background failure notifications",
	"本机信息":               "Machine",
	"这台电脑":               "This computer",
	"主机名":                "Hostname",
	"操作系统":               "System",
	"架构":                 "Architecture",
	"应用版本":               "App version",
	"远程机器与配对在 M2 提供；M1 只显示运行 odela 的这台电脑。": "Remote machines and pairing arrive in M2; M1 shows only this computer.",
	"版本与更新": "Version and updates",
	"当前版本":  "Current version",
	"更新服务暂不可用，请稍后重试。": "Updates are unavailable; try again later.",
	"发现新版本":  "New version available",
	"检查更新…":  "Check for updates…",
	"检查更新":   "Check for updates",
	"自动检查更新": "Check for updates automatically",
	"启动后和运行期间自动查找新版本。":      "Look for new versions at launch and while the app runs.",
	"自动下载并安装":               "Download and install automatically",
	"发现新版本后自动下载，并在下次启动时生效。": "Download new versions in the background and apply them on the next launch.",
	"尚未检查更新。":               "Not checked yet.",
	"上次检查":                  "Last checked",
	"未配置设置存储，改动不会保存":        "No settings store is configured; changes will not be saved.",
	"读取设置失败，已使用默认值":         "Could not read settings; using defaults.",
	"已保存":   "Saved",
	"保存失败：": "Save failed: ",

	"移除":    "Remove",
	"新建会话":  "New session",
	"重命名":   "Rename",
	"移除文件夹": "Remove folder",

	// Chat.
	"聊天":             "Chat",
	"开始对话":           "Start a conversation",
	"输入提示，或用 / 打开命令": "Type a prompt, or / for commands",
	"等待 core 连接…":    "Waiting for core…",
	"连接后即可开始对话":      "Connect core to start",
	"已连接":            "Connected",
	"输入提示开始对话":       "Type a prompt to start",
	"个原生命令":          "native commands",
	"图片":             "Image",
	"你的本地 agent 工作台": "Your local agent workspace",
	"思考":             "Thinking",
	"输出":             "Output",
	"参数":             "Arguments",
	"结果":             "Result",
	"命令":             "Command",
	"等待输出…":          "Waiting for output…",
	"内容":             "Content",
	"搜索中…":           "Searching…",
	"行":              "lines",
	"修改前":            "Before",
	"修改后":            "After",
	"查看完整 diff":      "View full diff",
	"修改前 / 修改后":      "Before / After",
	"修改已应用":          "Changes applied",
	"保存修改":           "Save changes",
	"在浏览器打开":         "Open in browser",
	"等待表单回答…":        "Waiting for the form…",
	"表单已处理":          "Form handled",
	"待办":             "Todo",
	"展开详情":           "Show details",
	"收起":             "Collapse",
	"错误":             "Error",
	"等待回答":           "Waiting for an answer",
	"正在运行…":          "Running…",
	"输入消息，Enter 发送，Shift+Enter 换行；↑↓ 历史；Tab 补全": "Message; Enter to send, Shift+Enter for a newline; ↑↓ history; Tab to accept prediction",
	"发送":        "Send",
	"停止":        "Stop",
	"无 git 分支":  "No git branch",
	"默认模型":      "Default model",
	"core 未连接":  "Core is not connected",
	"发送失败：":     "Send failed: ",
	"设置思考等级失败：": "Could not set thinking level: ",
	"设置模型失败：":   "Could not set model: ",
	"正在加载模型…":   "Loading models…",
	"更多模型":      "More models",
	"推理等级":      "Reasoning level",
	"由模型自动选择":   "Chosen automatically by the model",
	"自动":        "Auto",
	"自动选择推理等级":  "Choose the reasoning level automatically",
	"模型目录不可用，手动输入 provider/modelId": "Model catalog unavailable; enter provider/modelId",
	"会话未运行，先发送消息或重启应用后再选择模型":        "Session is not running; send a message or restart the app, then pick a model",
	"找不到 OMP，请检查启动环境 PATH":          "OMP not found; check the PATH of the launch environment",
	"需要回答":         "Needs an answer",
	"需要批准":         "Needs approval",
	"取消":           "Cancel",
	"已提交，等待 core…": "Submitted; waiting for core…",
	"允许":           "Allow",
	"拒绝":           "Deny",
	"提交":           "Submit",
	"表单没有可填写字段":    "This form has no fields",
	"请填写：":         "Required: ",
	"请输入数字：":       "Enter a number: ",
	"请选择：":         "Choose: ",
	"回答失败：":        "Answer failed: ",
	"中止失败：":        "Abort failed: ",
	"已回答":          "Answered",
	"已取消":          "Cancelled",
	"已超时":          "Timed out",
	"已使用默认值":       "Used default",
	"已允许":          "Allowed",
	"已拒绝":          "Denied",
	"（空消息）":        "(empty message)",
	"权限":           "Permission",
	"权限模式":         "Permission mode",
	"每次询问":         "Ask",
	"每次询问 + 记住":    "Ask + remember",
	"读写自动":         "Write",
	"完全访问":         "YOLO",
	"设置权限失败：":      "Could not set permission: ",
	"每次询问（只读自动）":   "Ask every time (read-only auto)",
	"每次询问（记住已允许的文件和目录）":            "Ask every time (remember allowed files and folders)",
	"自动批准读取和工作区写入":                 "Auto-approve reads and workspace writes",
	"完全访问（YOLO，全部自动批准）":            "Full access (YOLO; approve everything)",
	"Pi 没有内置审批，工具按 Pi 自身权限运行":      "Pi has no built-in approval; tools use Pi's own permissions.",
	"Pi 不自带权限系统；工具按启动 Pi 的用户权限运行。": "Pi has no permission system; tools run with the user's permissions.",
	"always-ask：只读自动；always-ask-cached：可记住文件和目录；write：读取与工作区写入自动；yolo：全部自动。": "always-ask: read-only auto; always-ask-cached: remember files and folders; write: reads and workspace writes auto; yolo: everything auto.",
	"消息导航":  "Message navigator",
	"压缩上下文": "Compact context",
	"恢复会话":  "Resume session",
	"切换模型":  "Switch model",
	"运行技能":  "Run a skill",
	"跳到最新":  "Jump to latest",

	// Files.
	"文件":  "Files",
	"文件夹": "Files",
	"编辑":  "Edit",
	"并排":  "Split",
	"统一":  "Unified",
	"预览":  "Preview",
	"未保存": "Unsaved",
	"刷新":  "Refresh",
	"关闭":  "Close",
	"纯文本": "Plain text",
	"打开文件后在这里查看更改。":  "Open a file to see changes here.",
	"没有未保存的更改。":      "No unsaved changes.",
	"没有可显示的 git 分支。": "No git branches to show.",
	"无法预览：":          "Cannot preview: ",
	"二进制文件":          "Binary file",
	"（空文件）":          "(empty file)",
	"文件预览":           "File preview",
	"当前分支 ·":         "Current branch ·",

	// Browser.
	"浏览器":     "Browser",
	"本地内容":    "Local content",
	"转到":      "Go",
	"查找":      "Find",
	"浏览器尚未就绪": "Browser is not ready",
	"窗口就绪并打开标签页后显示页面":                "Pages appear once a tab is open.",
	"页面以不受信任方式加载":                    "Pages load as untrusted content.",
	"仅允许无凭据的 HTTP(S) 导航；每个标签页与项目绑定。": "Only credential-free HTTP(S) navigation is allowed; each tab is bound to the project.",
	"新标签页": "New tab",

	// Notifications.
	"会话已完成。":     "The session finished.",
	"回合已完成。":     "The turn finished.",
	"有工具调用等待批准。": "A tool call is waiting for approval.",
	"后台会话出现错误。":  "A background session failed.",
}
