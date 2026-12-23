import { afterEach, describe, expect, it, vi } from 'vitest'
import { BridgeCallError } from '@/bridge/desktop-bridge'
import { createFakeBridge, sampleBot, sampleMessage } from '@/test/fake-desktop-bridge'
import { AppStore } from './app-store'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

afterEach(() => {
  vi.useRealTimers()
})

describe('AppStore M2 flows', () => {
  it('auto markRead when focused and viewing unread bot; suppressed when unfocused', async () => {
    const markRead = vi.fn(async (input: { botId: string }) => ({
      botId: input.botId,
      last_read_message_id: 'm1',
      unread_count: 0,
    }))
    const { bridge } = createFakeBridge({
      listBots: vi.fn(async () => [{ ...sampleBot('odela', 'odela'), unread_count: 2 }]),
      markRead,
    })
    const store = new AppStore(bridge)
    store.setWindowFocus(true)
    store.start()
    await flush()
    await flush()
    await wait(260)
    expect(markRead).toHaveBeenCalledWith({ botId: 'odela' })
    expect(store.getSnapshot().bots[0].unread_count).toBe(0)
    expect(bridge.uiReportState).toHaveBeenCalled()
    store.stop()

    const unfocused = vi.fn(async () => ({ botId: 'odela', last_read_message_id: null, unread_count: 2 }))
    const second = createFakeBridge({
      listBots: vi.fn(async () => [{ ...sampleBot('odela', 'odela'), unread_count: 2 }]),
      markRead: unfocused,
    })
    const store2 = new AppStore(second.bridge)
    store2.setWindowFocus(false)
    store2.start()
    await flush()
    await flush()
    await wait(260)
    expect(unfocused).not.toHaveBeenCalled()
    store2.stop()
  })

  it('updates Bot via bots.update and merges bot.updated event', async () => {
    const updated = { ...sampleBot('odela', 'odela-new'), avatar: 'blob-3' as const, color: '#9b5cf6' }
    const updateBot = vi.fn(async () => updated)
    const { bridge, emit } = createFakeBridge({
      listBots: vi.fn(async () => [sampleBot('odela', 'odela')]),
      updateBot,
    })
    const store = new AppStore(bridge)
    store.start()
    await flush()
    await flush()
    await store.updateBot({ id: 'odela', name: 'odela-new', avatar: 'blob-3' })
    expect(updateBot).toHaveBeenCalledWith({ id: 'odela', name: 'odela-new', avatar: 'blob-3' })
    expect(store.getSnapshot().bots[0].name).toBe('odela-new')
    emit({
      type: 'daemon-event',
      event: { type: 'bot.updated', ts: '2026-12-23T08:00:00.000Z', bot: { ...updated, name: 'odela-2' } },
    })
    expect(store.getSnapshot().bots[0].name).toBe('odela-2')
    store.stop()
  })

  it('searches, jumps to message context, highlights, and retries failed jump', async () => {
    const hit = {
      botId: 'odela',
      message: sampleMessage('m_old', 'bot', { text: '更新发布页' }),
      snippet: '…更新发布页…',
    }
    const context = vi
      .fn()
      .mockRejectedValueOnce(new BridgeCallError({ code: -32002, message: 'message not found' }))
      .mockResolvedValueOnce([hit.message, sampleMessage('m_next', 'user')])
    const searchQuery = vi.fn(async () => ({ bots: [sampleBot('odela', 'odela')], messages: [hit] }))
    const { bridge } = createFakeBridge({
      listBots: vi.fn(async () => [sampleBot('odela', 'odela')]),
      searchQuery,
      context,
    })
    const store = new AppStore(bridge)
    store.setWindowFocus(true)
    store.start()
    await flush()
    await flush()
    await store.search('发布')
    expect(searchQuery).toHaveBeenCalledWith({ query: '发布' })
    expect(store.getSnapshot().search.result?.messages[0].message.id).toBe('m_old')

    expect(await store.jumpToMessage('odela', 'm_old')).toBe(false)
    expect(store.getSnapshot().search.jumpError).toBe('消息不存在')
    expect(store.getSnapshot().search.pendingJump).toEqual({ botId: 'odela', messageId: 'm_old' })

    expect(await store.retryJump()).toBe(true)
    expect(store.getSnapshot().highlight).toEqual({ botId: 'odela', messageId: 'm_old' })
    expect(store.getSnapshot().messages.odela.map((m) => m.id)).toEqual(['m_old', 'm_next'])
    store.clearSearch()
    expect(store.getSnapshot().search.result).toBeNull()
    store.stop()
  })

  it('handles navigation events and preferences/updater/attachment bridge methods', async () => {
    const { bridge, emit } = createFakeBridge({
      listBots: vi.fn(async () => [sampleBot('odela', 'odela'), sampleBot('b2', 'nimbus')]),
    })
    const store = new AppStore(bridge)
    store.setWindowFocus(true)
    store.start()
    await flush()
    await flush()
    emit({ type: 'open-settings' })
    expect(store.getSnapshot().openSettingsTick).toBe(1)
    emit({ type: 'navigate', botId: 'b2' })
    expect(store.getSnapshot().selectedBotId).toBe('b2')

    await store.updatePreferences({ closeToTray: false })
    expect(bridge.preferencesUpdate).toHaveBeenCalledWith({ closeToTray: false })
    expect(store.getSnapshot().preferences?.closeToTray).toBe(false)
    emit({ type: 'updater-state', state: { status: 'available', version: '0.1.75', availableVersion: '0.1.76' } })
    expect(store.getSnapshot().updater?.status).toBe('available')
    await skip(store.pickAttachments('odela', 5))
    await store.discardAttachment('odela', 'a_0123456789ab')
    expect(bridge.discardAttachment).toHaveBeenCalledWith({ botId: 'odela', attachmentId: 'a_0123456789ab' })
    store.stop()
  })
})

async function skip(promise: Promise<unknown>): Promise<void> {
  await promise.catch(() => undefined)
}
