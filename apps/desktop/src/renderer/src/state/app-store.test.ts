import { describe, expect, it, vi } from 'vitest'
import { BridgeCallError } from '@/bridge/desktop-bridge'
import { createFakeBridge, sampleBot, sampleMessage } from '@/test/fake-desktop-bridge'
import { AppStore } from './app-store'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('AppStore', () => {
  it('loads bots + messages on connected and applies daemon events idempotently', async () => {
    const { bridge, emit } = createFakeBridge({
      listBots: vi.fn(async () => [sampleBot('odela', 'odela', 'working')]),
      listMessages: vi.fn(async () => [sampleMessage('m1', 'bot')]),
    })
    const store = new AppStore(bridge)
    store.start()
    await flush()
    await flush()
    expect(store.getSnapshot().loaded).toBe(true)
    expect(store.getSnapshot().bots[0].status).toBe('working')
    expect(store.getSnapshot().messages.odela.map((m) => m.id)).toEqual(['m1'])

    const question = sampleMessage('q1', 'bot', {
      kind: 'question',
      options: ['A'],
      answered: false,
    })
    emit({ type: 'daemon-event', event: { type: 'message.created', ts: question.ts, botId: 'odela', message: question } })
    emit({ type: 'daemon-event', event: { type: 'message.created', ts: question.ts, botId: 'odela', message: question } })
    expect(store.getSnapshot().messages.odela.filter((m) => m.id === 'q1')).toHaveLength(1)

    const answer = sampleMessage('a1', 'user')
    emit({
      type: 'daemon-event',
      event: { type: 'message.created', ts: answer.ts, botId: 'odela', message: answer, questionId: 'q1' },
    })
    const list = store.getSnapshot().messages.odela
    expect(list.find((m) => m.id === 'q1')?.answered).toBe(true)
    expect(list.at(-1)?.id).toBe('a1')

    emit({ type: 'daemon-event', event: { type: 'bot.status', ts: answer.ts, botId: 'odela', status: null } })
    expect(store.getSnapshot().bots[0].status).toBeNull()
    store.stop()
  })

  it('keeps daemon receipt notice on send and surfaces failure without fake messages', async () => {
    const notice = sampleMessage('m_notice', 'system', { text: '发送失败：hc send 被拒绝' })
    const sent = sampleMessage('m_sent', 'user', { text: '你好' })
    const sendToBot = vi
      .fn()
      .mockResolvedValueOnce({ message: sent, delivered: false, notice })
      .mockRejectedValueOnce(new BridgeCallError({ code: -32602, message: 'invalid params' }))
    const { bridge } = createFakeBridge({
      listBots: vi.fn(async () => [sampleBot('odela', 'odela')]),
      listMessages: vi.fn(async () => []),
      sendToBot,
    })
    const store = new AppStore(bridge)
    store.start()
    await flush()
    await flush()
    await store.sendMessage('odela', '你好')
    expect(store.getSnapshot().messages.odela.map((m) => m.id)).toEqual(['m_sent', 'm_notice'])
    await expect(store.sendMessage('odela', 'x')).rejects.toBeInstanceOf(BridgeCallError)
    expect(store.getSnapshot().messages.odela).toHaveLength(2)
    store.stop()
  })

  it('reconciles question_answered (-32006) by refreshing the timeline', async () => {
    const answered = sampleMessage('q1', 'bot', {
      kind: 'question',
      options: ['A'],
      answered: true,
    })
    const listMessages = vi
      .fn()
      .mockResolvedValueOnce([sampleMessage('q1', 'bot', { kind: 'question', options: ['A'], answered: false })])
      .mockResolvedValueOnce([answered])
    const answer = vi.fn().mockRejectedValue(new BridgeCallError({ code: -32006, message: 'answered' }))
    const { bridge } = createFakeBridge({
      listBots: vi.fn(async () => [sampleBot('odela', 'odela')]),
      listMessages,
      answer,
    })
    const store = new AppStore(bridge)
    store.start()
    await flush()
    await flush()
    const outcome = await store.answerQuestion('odela', 'q1', '采用')
    expect(outcome).toEqual({ status: 'already_answered' })
    expect(store.getSnapshot().messages.odela[0].answered).toBe(true)
    store.stop()
  })

  it('treats bot_not_found on delete as already removed and refreshes', async () => {
    const listBots = vi
      .fn()
      .mockResolvedValueOnce([sampleBot('odela', 'odela'), sampleBot('b2', 'nimbus')])
      .mockResolvedValueOnce([sampleBot('odela', 'odela')])
    const deleteBot = vi.fn().mockRejectedValue(new BridgeCallError({ code: -32001, message: 'not found' }))
    const { bridge } = createFakeBridge({ listBots, deleteBot, listMessages: vi.fn(async () => []) })
    const store = new AppStore(bridge)
    store.start()
    await flush()
    await flush()
    const outcome = await store.deleteBot('b2')
    expect(outcome).toBe('not_found')
    expect(store.getSnapshot().bots.map((b) => b.id)).toEqual(['odela'])
    store.stop()
  })
})
