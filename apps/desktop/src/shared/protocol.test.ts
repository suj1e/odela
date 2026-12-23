import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BOT_STATUSES, DAEMON_EVENTS, RPC_METHODS } from './protocol'
import { BOT_PALETTE } from './defaults'

const contractsDir = resolve(process.cwd(), '../../contracts')
const examplesDir = resolve(contractsDir, 'examples')
const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'))
const readExample = (name: string): unknown => readJson(resolve(examplesDir, name))

describe('shared protocol alignment with contracts/', () => {
  it('lists the documented JSON-RPC methods', () => {
    expect([...RPC_METHODS]).toEqual([
      'config.get',
      'bots.list',
      'bots.get',
      'bots.suggest',
      'bots.create',
      'bots.delete',
      'messages.list',
      'messages.sendToBot',
      'messages.sendToUser',
      'messages.askUser',
      'messages.answer',
      'events.subscribe',
    ])
  })

  it('lists the documented daemon events', () => {
    expect([...DAEMON_EVENTS]).toEqual([
      'message.created',
      'bot.created',
      'bot.deleted',
      'bot.status',
    ])
  })

  it('uses OSC 7501 five statuses only', () => {
    expect([...BOT_STATUSES]).toEqual(['idle', 'working', 'done', 'blocked', 'error'])
  })

  it('aligns with canonical contracts/openrpc.json methods, events and errors', () => {
    const openrpc = readJson(resolve(contractsDir, 'openrpc.json')) as {
      methods: Array<{ name: string }>
      'x-odela-events': { eventTypes: string[] }
      components: { errors: Record<string, { code: number }> }
    }
    // M2 new RPCs/events land in contracts first; desktop production lists are updated in the desktop PR.
    expect(openrpc.methods.map((method) => method.name)).toEqual(expect.arrayContaining([...RPC_METHODS]))
    expect(openrpc['x-odela-events'].eventTypes).toEqual(expect.arrayContaining([...DAEMON_EVENTS]))
    const codes = Object.values(openrpc.components.errors).map((error) => error.code)
    expect(codes).toEqual(expect.arrayContaining([-32001, -32002, -32003, -32004, -32005, -32006, -32007]))
    expect(codes).not.toContain(-32008)
  })

  it('matches the contract palette', () => {
    expect(BOT_PALETTE.map((entry) => entry.value)).toEqual([
      '#3ecf9a',
      '#9b5cf6',
      '#ec4fa0',
      '#3b82f6',
      '#3fbf6f',
      '#f97316',
      '#f2c14e',
      '#ef5f5f',
    ])
  })

  it('matches contract example shapes', () => {
    const config = readExample('jsonrpc-config-response.json') as {
      result: Record<string, unknown>
    }
    expect(Object.keys(config.result).sort()).toEqual(['data_dir', 'default_agent', 'workspace_root'])

    const suggest = readExample('jsonrpc-suggest-response.json') as {
      result: Record<string, unknown>
    }
    expect(Object.keys(suggest.result).sort()).toEqual(['avatar', 'color', 'name', 'workspace'])

    const list = readExample('jsonrpc-response.json') as {
      result: { bots: Array<Record<string, unknown>> }
    }
    expect(Object.keys(list.result.bots[0]).sort()).toEqual(
      [
        'agent',
        'avatar',
        'color',
        'created_at',
        'id',
        'last_message',
        'last_read_message_id',
        'name',
        'status',
        'terminal_ref',
        'unread_count',
        'workspace',
      ].sort(),
    )

    const answer = readExample('jsonrpc-answer-response.json') as {
      result: Record<string, unknown>
    }
    expect(Object.keys(answer.result).sort()).toEqual([
      'delivered',
      'message',
      'question',
    ])

    const events = readFileSync(resolve(examplesDir, 'events.ndjson'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { type: string })
    expect(events.map((event) => event.type)).toEqual([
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
})
