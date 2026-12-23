import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BOT_STATUSES, DAEMON_EVENTS, RPC_METHODS } from './protocol'
import { BOT_PALETTE } from './defaults'

const contractsDir = resolve(process.cwd(), '../../contracts')
const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'))
const readExample = (name: string): unknown => readJson(resolve(contractsDir, 'examples', name))

describe('shared protocol alignment with contracts/', () => {
  it('lists the documented JSON-RPC methods', () => {
    expect([...RPC_METHODS]).toEqual([
      'config.get',
      'bots.list',
      'bots.get',
      'bots.suggest',
      'bots.create',
      'bots.update',
      'bots.delete',
      'messages.list',
      'messages.sendToBot',
      'messages.sendToUser',
      'messages.askUser',
      'messages.answer',
      'messages.markRead',
      'messages.context',
      'search.query',
      'attachments.import',
      'attachments.read',
      'attachments.discard',
      'events.subscribe',
    ])
  })

  it('lists the documented daemon events', () => {
    expect([...DAEMON_EVENTS]).toEqual([
      'message.created',
      'bot.created',
      'bot.updated',
      'bot.deleted',
      'bot.status',
      'bot.unread',
    ])
  })

  it('uses OSC 7501 five statuses only', () => {
    expect([...BOT_STATUSES]).toEqual(['idle', 'working', 'done', 'blocked', 'error'])
  })

  it('aligns with canonical contracts/openrpc.json (strict once M2 contracts are present)', () => {
    const openrpc = readJson(resolve(contractsDir, 'openrpc.json')) as {
      methods: Array<{ name: string }>
      'x-odela-events': { eventTypes: string[] }
      components: { errors: Record<string, { code: number }> }
    }
    const methodNames = openrpc.methods.map((method) => method.name)
    for (const name of methodNames) expect(RPC_METHODS).toContain(name)
    const hasM2 = methodNames.includes('search.query')
    if (hasM2) {
      expect(methodNames).toEqual([...RPC_METHODS])
      expect(openrpc['x-odela-events'].eventTypes).toEqual([...DAEMON_EVENTS])
      const codes = Object.values(openrpc.components.errors).map((error) => error.code)
      expect(codes).toEqual(
        expect.arrayContaining([-32010, -32011, -32012, -32013, -32014, -32015]),
      )
    } else {
      for (const type of openrpc['x-odela-events'].eventTypes) expect(DAEMON_EVENTS).toContain(type)
      const codes = Object.values(openrpc.components.errors).map((error) => error.code)
      expect(codes).toEqual(expect.arrayContaining([-32001, -32002, -32006, -32007]))
    }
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

  it('matches contract example shapes that exist in contracts/', () => {
    const config = readExample('jsonrpc-config-response.json') as { result: Record<string, unknown> }
    expect(Object.keys(config.result).sort()).toEqual(['data_dir', 'default_agent', 'workspace_root'])
    const suggest = readExample('jsonrpc-suggest-response.json') as { result: Record<string, unknown> }
    expect(Object.keys(suggest.result)).toEqual(expect.arrayContaining(['color', 'name', 'workspace']))
    const answer = readExample('jsonrpc-answer-response.json') as { result: Record<string, unknown> }
    expect(Object.keys(answer.result).sort()).toEqual(['delivered', 'message', 'question'])
    const events = readFileSync(resolve(contractsDir, 'examples', 'events.ndjson'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { type: string })
    for (const event of events) expect(DAEMON_EVENTS).toContain(event.type)
  })
})
