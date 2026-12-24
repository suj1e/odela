import { describe, expect, it } from 'vitest'
import { appReducer, initialAppState } from './app-reducer'
import { sampleBot, sampleMessage } from '@/test/fake-desktop-bridge'

describe('appReducer M2 actions', () => {
  it('handles bot.updated and bot.unread authoritatively', () => {
    let state = appReducer(initialAppState, {
      type: 'load/succeeded',
      bots: [sampleBot('odela', 'odela')],
    })
    state = appReducer(state, {
      type: 'bot/updated',
      bot: { ...sampleBot('odela', 'odela'), name: 'odela-new', avatar: 'blob-3', color: '#9b5cf6' },
    })
    expect(state.bots[0]).toMatchObject({ name: 'odela-new', avatar: 'blob-3' })
    state = appReducer(state, {
      type: 'bot/unread',
      botId: 'odela',
      unreadCount: 4,
      lastReadMessageId: 'm_2',
    })
    expect(state.bots[0]).toMatchObject({ unread_count: 4, last_read_message_id: 'm_2' })
  })

  it('loads context window without overwriting last_message and tracks highlight/jump state', () => {
    let state = appReducer(initialAppState, {
      type: 'load/succeeded',
      bots: [{ ...sampleBot('odela', 'odela'), last_message: sampleMessage('m_latest') }],
    })
    state = appReducer(state, {
      type: 'search/jumpStarted',
      botId: 'odela',
      messageId: 'm_old',
    })
    expect(state.search.jumpLoading).toBe(true)
    const context = [sampleMessage('m_old'), sampleMessage('m_next')]
    state = appReducer(state, {
      type: 'search/jumpSucceeded',
      botId: 'odela',
      messageId: 'm_old',
      messages: context,
    })
    expect(state.messages.odela.map((m) => m.id)).toEqual(['m_old', 'm_next'])
    expect(state.bots[0].last_message?.id).toBe('m_latest')
    expect(state.highlight).toEqual({ botId: 'odela', messageId: 'm_old' })
    expect(state.search.pendingJump).toBeNull()
    state = appReducer(state, { type: 'search/jumpFailed', error: '消息不存在' })
    expect(state.search.jumpError).toBe('消息不存在')
    state = appReducer(state, { type: 'highlight/clear' })
    expect(state.highlight).toBeNull()
  })

  it('tracks search lifecycle, preferences, capabilities, updater and open-settings tick', () => {
    let state = initialAppState
    state = appReducer(state, { type: 'search/started', query: '发布' })
    expect(state.search.loading).toBe(true)
    state = appReducer(state, {
      type: 'search/loaded',
      query: '发布',
      result: { bots: [], messages: [] },
    })
    expect(state.search.loading).toBe(false)
    expect(state.search.result).toEqual({ bots: [], messages: [] })
    state = appReducer(state, { type: 'search/failed', query: '发布', error: '操作失败，请重试' })
    expect(state.search.error).toBe('操作失败，请重试')
    state = appReducer(state, { type: 'search/cleared' })
    expect(state.search.query).toBe('')
    expect(state.search.result).toBeNull()

    state = appReducer(state, {
      type: 'preferences/loaded',
      preferences: {
        version: 1,
        closeToTray: false,
        notificationsEnabled: true,
        globalShortcutEnabled: true,
        autoCheckUpdates: false,
        showBotInHerdrApp: true,
      },
    })
    expect(state.preferences?.closeToTray).toBe(false)
    state = appReducer(state, {
      type: 'capabilities/loaded',
      capabilities: {
        trayAvailable: false,
        notificationsSupported: false,
        shortcutState: 'failed',
        herdrStatus: {
          state: 'unavailable',
          message: 'herdr-app 未运行或不可用',
          managedCount: 0,
        },
      },
    })
    expect(state.capabilities?.shortcutState).toBe('failed')
    expect(state.herdrStatus?.state).toBe('unavailable')
    state = appReducer(state, {
      type: 'herdr/status',
      status: { state: 'synced', message: '已同步到 herdr-app：1 个 Bot 终端', managedCount: 1 },
    })
    expect(state.herdrStatus?.state).toBe('synced')
    state = appReducer(state, {
      type: 'updater/state',
      state: { status: 'downloading', version: '0.1.75', percent: 40 },
    })
    expect(state.updater?.percent).toBe(40)
    state = appReducer(state, { type: 'ui/openSettings' })
    expect(state.openSettingsTick).toBe(1)
  })
})
