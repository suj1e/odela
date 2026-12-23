import type { Message } from '@shared/protocol'

export interface NotificationMessageInput {
  botId: string
  botName: string
  message: Message
}

export interface NotificationContent {
  title: string
  body: string
  botId: string
}

export const NOTIFICATION_DEBOUNCE_MS = 2_000
export const NOTIFICATION_MAX_WINDOW_MS = 5_000
export const NOTIFICATION_MAX_TEXT = 120

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** 通知正文（ADR-0028）：question 前缀、纯附件文案、单行截断 ~120 字。 */
export function summarizeNotification(message: Message): string {
  let raw = collapse(message.text)
  if (message.kind === 'question') raw = `需要你拍板：${raw}`
  if (!raw && message.attachments && message.attachments.length > 0) {
    raw = `发送了附件：${message.attachments.map((item) => item.name).join('、')}`
  }
  if (raw.length <= NOTIFICATION_MAX_TEXT) return raw
  return `${raw.slice(0, NOTIFICATION_MAX_TEXT - 1)}…`
}

/** 仅窗口失焦/隐藏/最小化时通知；前台查看/前台其他 Bot 不弹（只计未读）。 */
export function shouldNotify(options: {
  role: Message['role']
  notificationsEnabled: boolean
  notificationsSupported: boolean
  windowFocused: boolean
  windowVisible: boolean
}): boolean {
  if (!options.notificationsEnabled || !options.notificationsSupported) return false
  if (options.role !== 'bot') return false
  return !(options.windowFocused && options.windowVisible)
}

interface PendingBatch {
  botId: string
  botName: string
  count: number
  latest: Message
  firstAt: number
  timer: ReturnType<typeof setTimeout>
}

/** 同一 Bot 2s 静默合并、最长 5s 窗口；不同 Bot 独立；测试可用 fake timers。 */
export class NotificationBatcher {
  private readonly pending = new Map<string, PendingBatch>()

  constructor(
    private readonly emit: (content: NotificationContent) => void,
    private readonly now: () => number = () => Date.now(),
  ) {}

  enqueue(input: NotificationMessageInput): void {
    const existing = this.pending.get(input.botId)
    if (existing) {
      existing.count += 1
      existing.latest = input.message
      existing.botName = input.botName
      clearTimeout(existing.timer)
      const elapsed = this.now() - existing.firstAt
      const delay = Math.max(0, Math.min(NOTIFICATION_DEBOUNCE_MS, NOTIFICATION_MAX_WINDOW_MS - elapsed))
      existing.timer = setTimeout(() => this.flush(input.botId), delay)
      return
    }
    const entry: PendingBatch = {
      botId: input.botId,
      botName: input.botName,
      count: 1,
      latest: input.message,
      firstAt: this.now(),
      timer: setTimeout(() => this.flush(input.botId), NOTIFICATION_DEBOUNCE_MS),
    }
    this.pending.set(input.botId, entry)
  }

  flush(botId: string): void {
    const entry = this.pending.get(botId)
    if (!entry) return
    clearTimeout(entry.timer)
    this.pending.delete(botId)
    this.emit({
      title: entry.botName,
      body:
        entry.count > 1
          ? `${entry.botName}：${entry.count} 条新消息`
          : summarizeNotification(entry.latest),
      botId: entry.botId,
    })
  }

  clear(): void {
    for (const entry of this.pending.values()) clearTimeout(entry.timer)
    this.pending.clear()
  }
}

export interface NotifierDeps {
  isSupported: () => boolean
  getPreferences: () => { notificationsEnabled: boolean }
  getWindowState: () => { focused: boolean; visible: boolean }
  resolveBotName: (botId: string) => Promise<string>
  onActivate: (botId: string) => void
  createNotification: (options: {
    title: string
    body: string
    onClick: () => void
    onFailed: () => void
  }) => void
}

/** Electron Notification 封装：支持性/失败显式记录，不伪造发送成功。 */
export class DesktopNotifier {
  private readonly batcher: NotificationBatcher
  private failureMessage: string | null = null

  constructor(private readonly deps: NotifierDeps) {
    this.batcher = new NotificationBatcher((content) => this.show(content))
  }

  notifyBotMessage(botId: string, message: Message): void {
    const supported = this.deps.isSupported()
    if (
      !shouldNotify({
        role: message.role,
        notificationsEnabled: this.deps.getPreferences().notificationsEnabled,
        notificationsSupported: supported,
        windowFocused: this.deps.getWindowState().focused,
        windowVisible: this.deps.getWindowState().visible,
      })
    ) {
      return
    }
    void this.deps
      .resolveBotName(botId)
      .then((botName) => this.batcher.enqueue({ botId, botName, message }))
      .catch(() => {
        this.failureMessage = '无法解析 Bot 名称，通知未发送'
      })
  }

  private show(content: NotificationContent): void {
    try {
      this.deps.createNotification({
        title: content.title,
        body: content.body,
        onClick: () => this.deps.onActivate(content.botId),
        onFailed: () => {
          this.failureMessage = '系统通知发送失败'
        },
      })
    } catch {
      this.failureMessage = '系统通知发送失败'
    }
  }

  getStatus(): { supported: boolean; error: string | null } {
    return { supported: this.deps.isSupported(), error: this.failureMessage }
  }

  clear(): void {
    this.batcher.clear()
  }
}
