import { describe, expect, it } from 'vitest'
import type { Bot, Message } from '@shared/protocol'
import { appReducer, initialAppState, type AppState } from './app-reducer'

const bot = (id: string, name: string, status: Bot['status'] = 'idle'): Bot => ({
  id,
  name,
  color: '#3ecf9a',
  avatar: 'blob-0',
  workspace: `/home/me/odela-workspace/${name}`,
  agent: 'pi',
  terminal_ref: 't1',
  created_at: '2026-12-23T08:00:00.000Z',
  status,
  last_message: null,
  unread_count: 0,
  last_read_message_id: null,
})

const message = (id: string, ts: string, role: Message['role'] = 'bot', extra: Partial<Message> = {}): Message => ({
  id,
  ts,
  role,
  kind: 'text',
  text: id,
  ...extra,
})

describe('appReducer', () => {
  it('loads bots and keeps the first selected, then prunes removed bots', () => {
    const loaded = appReducer(initialAppState, {
      type: 'load/succeeded',
      bots: [bot('odela', 'odela'), bot('b_nimbus', 'nimbus')],
    })
    expect(loaded.loaded).toBe(true)
    expect(loaded.selectedBotId).toBe('odela')
    const withMessages = appReducer(loaded, {
      type: 'messages/loaded',
      botId: 'b_nimbus',
      messages: [message('m1', '2026-12-23T08:01:00.000Z')],
    })
    expect(withMessages.bots[1].last_message?.id).toBe('m1')
    const pruned = appReducer({ ...withMessages, selectedBotId: 'b_nimbus' }, {
      type: 'load/succeeded',
      bots: [bot('odela', 'odela')],
    })
    expect(pruned.selectedBotId).toBe('odela')
    expect(pruned.messages.b_nimbus).toBeUndefined()
  })

  it('dedupes message/received and marks question answered by questionId', () => {
    let state: AppState = appReducer(initialAppState, {
      type: 'load/succeeded',
      bots: [bot('odela', 'odela', 'working')],
    })
    const question = message('q1', '2026-12-23T08:02:00.000Z', 'bot', {
      kind: 'question',
      text: '选哪个？',
      options: ['A', 'B'],
      answered: false,
    })
    state = appReducer(state, { type: 'messages/loaded', botId: 'odela', messages: [question] })
    const answer = message('a1', '2026-12-23T08:02:30.000Z', 'user')
    state = appReducer(state, { type: 'message/received', botId: 'odela', message: answer, questionId: 'q1' })
    state = appReducer(state, { type: 'message/received', botId: 'odela', message: answer, questionId: 'q1' })
    expect(state.messages.odela.map((item) => item.id)).toEqual(['q1', 'a1'])
    expect(state.messages.odela[0].answered).toBe(true)
    expect(state.bots[0].last_message?.id).toBe('a1')
  })

  it('maps bot status null and working without inventing a sixth state', () => {
    let state = appReducer(initialAppState, {
      type: 'load/succeeded',
      bots: [bot('odela', 'odela', 'working')],
    })
    expect(state.bots[0].status).toBe('working')
    state = appReducer(state, { type: 'bot/status', botId: 'odela', status: null })
    expect(state.bots[0].status).toBeNull()
    state = appReducer(state, { type: 'bot/status', botId: 'odela', status: 'blocked' })
    expect(state.bots[0].status).toBe('blocked')
  })

  it('selects the next bot at the same index (or previous) on delete', () => {
    let state = appReducer(initialAppState, {
      type: 'load/succeeded',
      bots: [bot('a', 'a'), bot('b', 'b'), bot('c', 'c')],
    })
    state = appReducer(state, { type: 'bot/selected', botId: 'b' })
    state = appReducer(state, { type: 'bot/deleted', botId: 'b' })
    expect(state.selectedBotId).toBe('c')
    state = appReducer(state, { type: 'bot/deleted', botId: 'c' })
    expect(state.selectedBotId).toBe('a')
    state = appReducer(state, { type: 'bot/deleted', botId: 'a' })
    expect(state.selectedBotId).toBeNull()
  })
})
