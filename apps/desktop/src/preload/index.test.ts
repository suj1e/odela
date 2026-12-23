import { beforeAll, describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS, type OdelaBridge } from '@shared/bridge'

const invoke = vi.fn()
const send = vi.fn()
const on = vi.fn()
const removeListener = vi.fn()
let exposed: OdelaBridge | null = null

vi.mock('electron', () => ({
  contextBridge: {
    exposeInMainWorld: vi.fn((_key: string, api: OdelaBridge) => {
      exposed = api
    }),
  },
  ipcRenderer: {
    invoke: (...args: unknown[]) => invoke(...args),
    send: (...args: unknown[]) => send(...args),
    on: (...args: unknown[]) => on(...args),
    removeListener: (...args: unknown[]) => removeListener(...args),
  },
}))

describe('preload narrow bridge', () => {
  beforeAll(async () => {
    await import('./index')
  })

  it('exposes only fixed, intent-specific methods without arbitrary invoke', async () => {
    expect(exposed).not.toBeNull()
    const api = exposed as OdelaBridge
    expect(Object.keys(api)).not.toContain('invoke')
    expect(Object.keys(api)).not.toContain('ipcRenderer')
    await api.desktopInfo()
    expect(invoke).toHaveBeenLastCalledWith(IPC_CHANNELS.desktopInfo)
    await api.preferences.update({ closeToTray: false })
    expect(invoke).toHaveBeenLastCalledWith(IPC_CHANNELS.preferencesUpdate, { closeToTray: false })
    await api.bots.update({ id: 'odela', avatar: 'blob-1' })
    expect(invoke).toHaveBeenLastCalledWith(IPC_CHANNELS.botsUpdate, { id: 'odela', avatar: 'blob-1' })
    await api.messages.markRead({ botId: 'odela' })
    expect(invoke).toHaveBeenLastCalledWith(IPC_CHANNELS.messagesMarkRead, { botId: 'odela' })
    await api.messages.context({ botId: 'odela', messageId: 'm1' })
    expect(invoke).toHaveBeenLastCalledWith(IPC_CHANNELS.messagesContext, {
      botId: 'odela',
      messageId: 'm1',
    })
    await api.search.query({ query: '发布' })
    expect(invoke).toHaveBeenLastCalledWith(IPC_CHANNELS.searchQuery, { query: '发布' })
    await api.attachments.pick({ botId: 'odela', maxCount: 5 })
    expect(invoke).toHaveBeenLastCalledWith(IPC_CHANNELS.attachmentsPick, {
      botId: 'odela',
      maxCount: 5,
    })
    await api.updater.check()
    expect(invoke).toHaveBeenLastCalledWith('updater:check')
    api.uiReportState({ selectedBotId: 'odela', unreadTotal: 2 })
    expect(send).toHaveBeenLastCalledWith(IPC_CHANNELS.uiReportState, {
      selectedBotId: 'odela',
      unreadTotal: 2,
    })
  })

  it('subscribes only to the single bridge event channel and unsubscribes', () => {
    const listener = vi.fn()
    const unsubscribe = exposed!.subscribe(listener)
    expect(on).toHaveBeenCalledWith(IPC_CHANNELS.bridgeEvent, expect.any(Function))
    const handler = on.mock.calls[on.mock.calls.length - 1]?.[1] as (event: unknown, payload: unknown) => void
    handler({}, { type: 'open-settings' })
    expect(listener).toHaveBeenCalledWith({ type: 'open-settings' })
    unsubscribe()
    expect(removeListener).toHaveBeenCalledWith(IPC_CHANNELS.bridgeEvent, handler)
  })
})
