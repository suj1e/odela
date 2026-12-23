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
import {
  parseAttachmentImportResult,
  parseAttachmentReadResult,
  parseContextMessages,
  parseMarkReadResult,
  parseSearchResult,
} from './daemon-wire-m2'

const contractsDir = resolve(process.cwd(), '../../contracts/examples')
const readExample = (name: string): Record<string, unknown> =>
  JSON.parse(readFileSync(resolve(contractsDir, name), 'utf8')) as Record<string, unknown>

const botFixture = {
  id: 'odela',
  name: 'odela',
  color: '#3ecf9a',
  avatar: 'blob-2',
  workspace: '/home/me/odela-workspace/odela',
  agent: 'pi',
  terminal_ref: 't7',
  created_at: '2026-12-23T08:00:00.000Z',
  status: 'idle',
  last_message: null,
  unread_count: 0,
  last_read_message_id: null,
}

describe('daemon-wire strictly aligns with contracts/', () => {
  it('parses canonical M2 contract examples', () => {
    const bots = parseBotsList(readExample('jsonrpc-response.json').result)
    expect(bots?.[0]).toMatchObject({
      id: 'odela',
      avatar: 'blob-0',
      unread_count: 0,
      last_read_message_id: null,
    })
    expect(parseBotSuggestion(readExample('jsonrpc-suggest-response.json').result)?.avatar).toBeTruthy()
    expect(parseMarkReadResult(readExample('jsonrpc-markread-response.json').result)?.unread_count).toBe(0)
    expect(parseContextMessages(readExample('jsonrpc-context-response.json').result)?.length).toBeGreaterThan(0)
    expect(parseSearchResult(readExample('jsonrpc-search-response.json').result)?.messages[0]?.snippet).toBeTruthy()
    expect(parseAttachmentImportResult(readExample('jsonrpc-attachments-import-response.json').result)?.name).toBe('notes.txt')
    expect(parseAttachmentReadResult(readExample('jsonrpc-attachments-read-response.json').result)?.eof).toBe(true)
    const eventLines = readFileSync(resolve(contractsDir, 'events.ndjson'), 'utf8').trim().split('\n')
    const parsedEvents = eventLines.map(parseDaemonEventLine)
    expect(parsedEvents.every(Boolean)).toBe(true)
    expect(parsedEvents.map((event) => event?.type)).toEqual([
      'message.created',
      'message.created',
      'bot.created',
      'bot.updated',
      'bot.unread',
      'bot.unread',
      'bot.status',
      'bot.status',
      'bot.deleted',
    ])
  })

  it('parses config.get example and R2 config/bot payloads', () => {
    const result = readExample('jsonrpc-config-response.json').result
    expect(parseConfig(result)).toEqual({
      default_agent: 'pi',
      workspace_root: '/home/me/odela-workspace',
      data_dir: '/home/me/.odela',
    })
    expect(
      parseBotSuggestion({
        name: 'nimbus',
        color: '#9b5cf6',
        avatar: 'blob-1',
        workspace: '/home/me/odela-workspace/nimbus',
      }),
    ).toEqual({
      name: 'nimbus',
      color: '#9b5cf6',
      avatar: 'blob-1',
      workspace: '/home/me/odela-workspace/nimbus',
    })
    expect(parseBotsList({ bots: [botFixture] })?.[0]).toMatchObject({
      id: 'odela',
      avatar: 'blob-2',
      terminal_ref: 't7',
      status: 'idle',
      last_message: null,
      unread_count: 0,
      last_read_message_id: null,
    })
  })

  it('does not fabricate missing bot fields or accept unknown status/avatar', () => {
    expect(parseBotsList({ bots: [botFixture] })).not.toBeNull()
    expect(parseBotsList({ bots: [{ ...botFixture, status: 'unknown' }] })).toBeNull()
    expect(parseBotsList({ bots: [{ ...botFixture, avatar: 'blob-9' }] })).toBeNull()
    const withoutLast = { ...botFixture }
    delete (withoutLast as Partial<typeof botFixture>).last_message
    expect(parseBotsList({ bots: [withoutLast] })).toBeNull()
    const withoutUnread = { ...botFixture }
    delete (withoutUnread as Partial<typeof botFixture>).unread_count
    expect(parseBotsList({ bots: [withoutUnread] })).toBeNull()
    const { agent: _agent, ...withoutAgent } = botFixture
    expect(parseBotsList({ bots: [withoutAgent] })).toBeNull()
  })

  it('parses answer result and attachment-only/empty-text message rules', () => {
    const attachment = {
      id: 'a_0123456789ab',
      name: 'screenshot.png',
      mime: 'image/png',
      size: 12345,
      sha256: 'a'.repeat(64),
      kind: 'image',
    }
    const answer = parseAnswerResult({
      question: {
        id: 'm_q',
        ts: '2026-12-23T08:02:10.500Z',
        role: 'bot',
        kind: 'question',
        text: '采用方案 A 吗？',
        options: ['采用', '暂不'],
        answered: true,
        attachments: [attachment],
      },
      message: {
        id: 'm_a',
        ts: '2026-12-23T08:02:24.000Z',
        role: 'user',
        kind: 'text',
        text: '',
        attachments: [attachment],
      },
      delivered: true,
    })
    expect(answer?.question.answered).toBe(true)
    expect(answer?.message.text).toBe('')
    expect(answer?.message.attachments?.[0].id).toBe('a_0123456789ab')

    expect(
      parseSendToBotResult({
        message: {
          id: 'm_1',
          ts: '2026-12-23T08:00:00.000Z',
          role: 'user',
          kind: 'text',
          text: '',
        },
        delivered: true,
      }),
    ).toBeNull()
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

  it('parses R2 result payloads and attachments', () => {
    expect(
      parseMarkReadResult({ botId: 'odela', last_read_message_id: null, unread_count: 0 }),
    ).toEqual({ botId: 'odela', last_read_message_id: null, unread_count: 0 })
    expect(
      parseSearchResult({
        bots: [botFixture],
        messages: [
          {
            botId: 'odela',
            message: {
              id: 'm_1',
              ts: '2026-12-23T08:00:00.000Z',
              role: 'bot',
              kind: 'text',
              text: '更新发布页',
            },
            snippet: '…更新发布页…',
          },
        ],
      })?.messages.length,
    ).toBe(1)
    expect(
      parseAttachmentImportResult({
        attachment: {
          id: 'a_0123456789ab',
          name: 'notes.txt',
          mime: 'text/plain',
          size: 3,
          sha256: 'b'.repeat(64),
          kind: 'file',
        },
      })?.name,
    ).toBe('notes.txt')
  })

  it('parses raw NDJSON events with M2 fields: bot.updated/bot.unread/system/questionId/null status', () => {
    const events = [
      parseDaemonEventLine(
        JSON.stringify({
          type: 'message.created',
          ts: '2026-12-23T08:01:02.123Z',
          botId: 'odela',
          message: {
            id: 'm_0a1b2c3d4e5f',
            ts: '2026-12-23T08:01:02.123Z',
            role: 'user',
            kind: 'text',
            text: '你好',
          },
        }),
      ),
      parseDaemonEventLine(
        JSON.stringify({
          type: 'message.created',
          ts: '2026-12-23T08:02:30.000Z',
          botId: 'odela',
          message: {
            id: 'm_3d4e5f607182',
            ts: '2026-12-23T08:02:30.000Z',
            role: 'system',
            kind: 'text',
            text: '发送失败：...',
          },
        }),
      ),
      parseDaemonEventLine(JSON.stringify({ type: 'bot.updated', ts: '2026-12-23T08:02:00.000Z', bot: botFixture })),
      parseDaemonEventLine(
        JSON.stringify({
          type: 'bot.unread',
          ts: '2026-12-23T08:02:00.000Z',
          botId: 'odela',
          unreadCount: 3,
          lastReadMessageId: null,
        }),
      ),
      parseDaemonEventLine(
        JSON.stringify({
          type: 'bot.status',
          ts: '2026-12-23T08:03:00.000Z',
          botId: 'odela',
          status: null,
          reason: 'terminal_missing',
        }),
      ),
      parseDaemonEventLine(
        JSON.stringify({ type: 'bot.deleted', ts: '2026-12-23T08:10:00.000Z', botId: 'b_9a8b7c6d5e4f' }),
      ),
    ]
    expect(events.every(Boolean)).toBe(true)
    expect(events[1]).toMatchObject({ type: 'message.created', message: { role: 'system' } })
    expect(events[2]).toMatchObject({ type: 'bot.updated', bot: { avatar: 'blob-2', unread_count: 0 } })
    expect(events[3]).toMatchObject({ type: 'bot.unread', unreadCount: 3, lastReadMessageId: null })
    expect(events[4]).toMatchObject({ type: 'bot.status', status: null, reason: 'terminal_missing' })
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
