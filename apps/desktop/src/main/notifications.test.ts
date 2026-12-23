import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Message } from '@shared/protocol'
import {
  DesktopNotifier,
  NotificationBatcher,
  NOTIFICATION_MAX_TEXT,
  shouldNotify,
  summarizeNotification,
} from './notifications'

const botMessage = (text: string, kind: Message['kind'] = 'text', attachments?: Message['attachments']): Message => ({
  id: 'm1',
  ts: '2026-12-23T08:00:00.000Z',
  role: 'bot',
  kind,
  text,
  ...(attachments ? { attachments } : {}),
})

afterEach(() => {
  vi.useRealTimers()
})

describe('notification rules and formatting', () => {
  it('only notifies when enabled/supported, role=bot and window not focused+visible', () => {
    const base = {
      role: 'bot' as const,
      notificationsEnabled: true,
      notificationsSupported: true,
      windowFocused: false,
      windowVisible: true,
    }
    expect(shouldNotify(base)).toBe(true)
    expect(shouldNotify({ ...base, windowFocused: true, windowVisible: true })).toBe(false)
    expect(shouldNotify({ ...base, windowVisible: false })).toBe(true)
    expect(shouldNotify({ ...base, notificationsEnabled: false })).toBe(false)
    expect(shouldNotify({ ...base, notificationsSupported: false })).toBe(false)
    expect(shouldNotify({ ...base, role: 'user' })).toBe(false)
    expect(shouldNotify({ ...base, role: 'system' })).toBe(false)
  })

  it('summarizes question, attachment-only and truncates to 120 chars', () => {
    expect(summarizeNotification(botMessage('采用方案 A 吗？', 'question'))).toBe('需要你拍板：采用方案 A 吗？')
    const attachment = {
      id: 'a_0123456789ab',
      name: 'shot.png',
      mime: 'image/png',
      size: 10,
      sha256: 'a'.repeat(64),
      kind: 'image' as const,
    }
    expect(summarizeNotification(botMessage('', 'text', [attachment]))).toBe('发送了附件：shot.png')
    const long = summarizeNotification(botMessage('长'.repeat(300)))
    expect(long.length).toBe(NOTIFICATION_MAX_TEXT)
    expect(long.endsWith('…')).toBe(true)
  })
})

describe('NotificationBatcher', () => {
  it('merges same-bot messages within 2s debounce and keeps bots separate', () => {
    vi.useFakeTimers()
    const emitted: Array<{ title: string; body: string; botId: string }> = []
    const batcher = new NotificationBatcher((content) => emitted.push(content))
    batcher.enqueue({ botId: 'odela', botName: 'odela', message: botMessage('第一条') })
    batcher.enqueue({ botId: 'odela', botName: 'odela', message: botMessage('第二条') })
    batcher.enqueue({ botId: 'nimbus', botName: 'nimbus', message: botMessage('另一个') })
    vi.advanceTimersByTime(1999)
    expect(emitted).toHaveLength(0)
    vi.advanceTimersByTime(1)
    expect(emitted).toHaveLength(2)
    expect(emitted.find((item) => item.botId === 'odela')?.body).toBe('odela：2 条新消息')
    expect(emitted.find((item) => item.botId === 'nimbus')?.body).toBe('另一个')
  })

  it('caps continuous messages at the 5s max window', () => {
    vi.useFakeTimers()
    const emitted: Array<{ body: string }> = []
    const batcher = new NotificationBatcher((content) => emitted.push(content))
    batcher.enqueue({ botId: 'odela', botName: 'odela', message: botMessage('a') })
    for (let i = 0; i < 6; i += 1) {
      vi.advanceTimersByTime(900)
      batcher.enqueue({ botId: 'odela', botName: 'odela', message: botMessage(`b${i}`) })
    }
    expect(emitted.some((item) => item.body === 'odela：6 条新消息')).toBe(true)
  })
})

describe('DesktopNotifier', () => {
  it('suppresses in-focus notifications and reports failures without faking success', async () => {
    vi.useFakeTimers()
    const createNotification = vi.fn()
    let focused = false
    const notifier = new DesktopNotifier({
      isSupported: () => true,
      getPreferences: () => ({ notificationsEnabled: true }),
      getWindowState: () => ({ focused, visible: true }),
      resolveBotName: async () => 'odela',
      onActivate: vi.fn(),
      createNotification,
    })
    focused = true
    notifier.notifyBotMessage('odela', botMessage('前台不通知'))
    await Promise.resolve()
    vi.advanceTimersByTime(3000)
    expect(createNotification).not.toHaveBeenCalled()

    focused = false
    notifier.notifyBotMessage('odela', botMessage('后台通知'))
    await Promise.resolve()
    await Promise.resolve()
    vi.advanceTimersByTime(2100)
    expect(createNotification).toHaveBeenCalledTimes(1)
    const options = createNotification.mock.calls[0]?.[0] as { title: string; body: string; onFailed: () => void }
    expect(options.title).toBe('odela')
    expect(options.body).toBe('后台通知')
    options.onFailed()
    expect(notifier.getStatus().error).toBe('系统通知发送失败')
  })
})
