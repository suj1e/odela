import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  parseAnswerResult,
  parseBotSuggestion,
  parseBotsList,
  parseConfig,
  parseDaemonEventLine,
  parseDeleteResult,
  parseSendToBotResult,
} from './daemon-wire'

const examples = resolve(process.cwd(), '../../contracts/examples')
const json = (name: string): unknown =>
  JSON.parse(readFileSync(resolve(examples, name), 'utf8'))

describe('daemon-wire strictly aligns with contracts/', () => {
  it('parses config.get / bots.suggest / bots.list examples', () => {
    expect(parseConfig((json('jsonrpc-config-response.json') as { result: unknown }).result)).toEqual({
      default_agent: 'pi',
      workspace_root: '/home/me/odela-workspace',
      data_dir: '/home/me/.odela',
    })
    expect(parseBotSuggestion((json('jsonrpc-suggest-response.json') as { result: unknown }).result)).toEqual({
      name: 'nimbus',
      color: '#9b5cf6',
      workspace: '/home/me/odela-workspace/nimbus',
    })
    const bots = parseBotsList((json('jsonrpc-response.json') as { result: unknown }).result)
    expect(bots?.[0]).toMatchObject({
      created_at: '2026-12-23T08:00:00.000Z',
      terminal_ref: 't7',
      status: 'idle',
      last_message: null,
    })
  })

  it('does not fabricate missing bot fields or accept unknown status', () => {
    const bot = {
      id: 'odela',
      name: 'odela',
      color: '#3ecf9a',
      workspace: '/home/me/odela-workspace/odela',
      agent: 'pi',
      terminal_ref: 't7',
      created_at: '2026-12-23T08:00:00.000Z',
      status: 'idle',
      last_message: null,
    }
    expect(parseBotsList({ bots: [bot] })).not.toBeNull()
    expect(parseBotsList({ bots: [{ ...bot, status: 'unknown' }] })).toBeNull()
    const withoutLast = { ...bot }
    delete (withoutLast as Partial<typeof bot>).last_message
    expect(parseBotsList({ bots: [withoutLast] })).toBeNull()
    const { agent: _agent, ...withoutAgent } = bot
    expect(parseBotsList({ bots: [withoutAgent] })).toBeNull()
  })

  it('parses answer result with question/message/delivered', () => {
    const result = parseAnswerResult((json('jsonrpc-answer-response.json') as { result: unknown }).result)
    expect(result?.question.answered).toBe(true)
    expect(result?.message.role).toBe('user')
    expect(result?.delivered).toBe(true)
  })

  it('rejects text messages with question-only fields and invalid roles', () => {
    expect(
      parseSendToBotResult({
        message: {
          id: 'm_1',
          ts: '2026-12-23T08:00:00.000Z',
          role: 'user',
          kind: 'text',
          text: 'hi',
          options: ['x'],
        },
        delivered: true,
      }),
    ).toBeNull()
    expect(
      parseSendToBotResult({
        message: { id: 'm_1', ts: '2026-12-23T08:00:00.000Z', role: 'narrator', kind: 'text', text: 'hi' },
        delivered: true,
      }),
    ).toBeNull()
    expect(parseDeleteResult({ deleted: true, id: 'b_x' })).toBe('b_x')
    expect(parseDeleteResult({ deleted: false, id: 'b_x' })).toBeNull()
  })

  it('parses raw NDJSON events with system role, questionId, null status/reason', () => {
    // M2 adds bot.updated/bot.unread events; this legacy parser test covers the
    // event types already implemented in desktop production code.
    const known = new Set(['message.created', 'bot.created', 'bot.deleted', 'bot.status'])
    const lines = readFileSync(resolve(examples, 'events.ndjson'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { type: string })
      .filter((event) => known.has(event.type))
      .map((event) => JSON.stringify(event))
    const events = lines.map(parseDaemonEventLine)
    expect(events.every(Boolean)).toBe(true)
    expect(events[0]).toMatchObject({ type: 'message.created' })
    expect(events[1]).toMatchObject({
      type: 'message.created',
      message: { role: 'system', kind: 'text' },
    })
    expect(events[2]).toMatchObject({ type: 'bot.created', bot: { status: 'idle' } })
    expect(events[3]).toMatchObject({ type: 'bot.status', status: 'working' })
    expect(events[4]).toMatchObject({ type: 'bot.status', status: null, reason: 'terminal_missing' })
    expect(events[5]).toMatchObject({ type: 'bot.deleted', botId: 'b_9a8b7c6d5e4f' })

    const answerEvent = parseDaemonEventLine(
      JSON.stringify({
        type: 'message.created',
        ts: '2026-12-23T08:02:24.000Z',
        botId: 'odela',
        questionId: 'm_2c3d4e5f6071',
        message: { id: 'm_4', ts: '2026-12-23T08:02:24.000Z', role: 'user', kind: 'text', text: '采用' },
      }),
    )
    expect(answerEvent).toMatchObject({ type: 'message.created', questionId: 'm_2c3d4e5f6071' })
  })
})
