// 仅用于 smoke 截图/冒烟的临时 daemon（contracts 协议的最小实现，不进产品包）。
import net from 'node:net'
import { unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const PALETTE = ['#3ecf9a', '#9b5cf6', '#ec4fa0', '#3b82f6', '#3fbf6f', '#f97316', '#f2c14e', '#ef5f5f']
const NAME_POOL = ['nimbus', 'willow', 'mochi', 'quartz', 'ember', 'juniper', 'sora', 'hazel']
const WORKSPACE_ROOT = 'C:/Users/me/odela-workspace'
const DATA_DIR = 'C:/Users/me/.odela'

function iso(ms) {
  return new Date(ms).toISOString()
}

function createState() {
  const now = Date.now()
  const min = 60_000
  const messages = new Map([
    [
      'odela',
      [
        { id: 'm_a1', ts: iso(now - 6 * min), role: 'bot', kind: 'text', text: '早上好，我是 odela。把要做的事发给我，我会安排 worker 去干，需要你拍板时再来找你。' },
        { id: 'm_a2', ts: iso(now - 5 * min), role: 'user', kind: 'text', text: '帮我更新一下发布页的续航文案。' },
        { id: 'm_a3', ts: iso(now - 4 * min), role: 'bot', kind: 'text', text: '我先确认一下产品规格，再给你方案。' },
        { id: 'm_a4', ts: iso(now - 3 * min), role: 'bot', kind: 'question', text: '关于发布页续航文案：我打算先改公开部分并跑一遍回归测试。是直接动手，还是先给你一份改动清单？', options: ['直接动手', '先给清单'], answered: false },
      ],
    ],
    [
      'b_nimbus',
      [
        { id: 'm_b1', ts: iso(now - 20 * min), role: 'user', kind: 'text', text: '整理这周的会议纪要。' },
        { id: 'm_b2', ts: iso(now - 18 * min), role: 'bot', kind: 'text', text: '已经整理完三份纪要，发到你的文档目录了。' },
      ],
    ],
  ])
  const lastOf = (id) => messages.get(id)?.at(-1) ?? null
  const bots = [
    { id: 'odela', name: 'odela', color: '#3ecf9a', workspace: `${WORKSPACE_ROOT}/odela`, agent: 'pi', terminal_ref: 't7', created_at: iso(now - 2 * 86400_000), status: 'working', last_message: lastOf('odela') },
    { id: 'b_nimbus', name: 'nimbus', color: '#9b5cf6', workspace: `${WORKSPACE_ROOT}/nimbus`, agent: 'pi', terminal_ref: 't8', created_at: iso(now - 86400_000), status: 'idle', last_message: lastOf('nimbus') },
  ]
  return { bots, messages }
}

export async function startSmokeDaemon() {
  const state = createState()
  const subscribers = new Set()
  const sockets = new Set()
  const endpoint = process.platform === 'win32' ? `\\\\.\\pipe\\odela-smoke-${process.pid}` : join(tmpdir(), `odela-smoke-${process.pid}.sock`)
  if (process.platform !== 'win32') {
    try { unlinkSync(endpoint) } catch {}
  }
  let counter = 0
  let suggestIndex = 3
  let botSeq = 1

  const emit = (event) => {
    const line = `${JSON.stringify(event)}\n`
    for (const socket of subscribers) {
      if (!socket.destroyed) socket.write(line)
    }
  }
  const nowIso = () => iso(Date.now())
  const findBot = (idOrName) => state.bots.find((b) => b.id === idOrName) ?? state.bots.find((b) => b.name === idOrName)
  const rpcError = (code, message, kind) => ({ code, message, data: { kind } })
  const errorKinds = { '-32602': 'invalid_params', '-32001': 'bot_not_found', '-32002': 'message_not_found', '-32003': 'invalid_bot_name', '-32004': 'invalid_color', '-32005': 'not_a_question', '-32006': 'question_answered', '-32007': 'hc_failed' }

  const handlers = {
    'config.get': () => ({ default_agent: 'pi', workspace_root: WORKSPACE_ROOT, data_dir: DATA_DIR }),
    'bots.list': () => ({ bots: state.bots.map((b) => ({ ...b })) }),
    'bots.suggest': (params) => {
      const existing = new Set(state.bots.map((b) => b.name))
      let name = NAME_POOL[suggestIndex % NAME_POOL.length]
      suggestIndex += 1
      let suffix = 2
      while (existing.has(name)) name = `${NAME_POOL[suggestIndex % NAME_POOL.length]}-${suffix++}`
      const color = typeof params.color === 'string' && PALETTE.includes(params.color) ? params.color : PALETTE[(botSeq + suggestIndex) % PALETTE.length]
      return { name, color, workspace: `${WORKSPACE_ROOT}/${name}` }
    },
    'bots.create': (params) => {
      const name = typeof params.name === 'string' && params.name.trim() ? params.name.trim() : `bot-${botSeq}`
      if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(name)) throw rpcError(-32003, 'invalid bot name', 'invalid_bot_name')
      if (params.color !== undefined && !PALETTE.includes(params.color)) throw rpcError(-32004, 'invalid color', 'invalid_color')
      const finalName = state.bots.some((b) => b.name === name) ? `${name}-${botSeq}` : name
      const bot = { id: `b_smoke${botSeq++}`, name: finalName, color: params.color ?? PALETTE[0], workspace: `${WORKSPACE_ROOT}/${finalName}`, agent: 'pi', terminal_ref: `t${10 + botSeq}`, created_at: nowIso(), status: 'idle', last_message: null }
      state.bots.push(bot)
      state.messages.set(bot.id, [])
      emit({ type: 'bot.created', ts: nowIso(), bot })
      return { bot }
    },
    'bots.delete': (params) => {
      const bot = findBot(params.id)
      if (!bot) throw rpcError(-32001, 'bot not found', 'bot_not_found')
      state.bots = state.bots.filter((b) => b.id !== bot.id)
      state.messages.delete(bot.id)
      emit({ type: 'bot.deleted', ts: nowIso(), botId: bot.id })
      return { deleted: true, id: bot.id }
    },
    'messages.list': (params) => {
      const bot = findBot(params.botId)
      if (!bot) throw rpcError(-32001, 'bot not found', 'bot_not_found')
      return { messages: [...(state.messages.get(bot.id) ?? [])] }
    },
    'messages.sendToBot': (params) => {
      const bot = findBot(params.botId)
      if (!bot) throw rpcError(-32001, 'bot not found', 'bot_not_found')
      if (typeof params.text !== 'string' || !params.text.trim()) throw rpcError(-32602, 'empty text', 'invalid_params')
      const message = { id: `m_u${++counter}`, ts: nowIso(), role: 'user', kind: 'text', text: params.text }
      const list = state.messages.get(bot.id) ?? []
      list.push(message)
      state.messages.set(bot.id, list)
      bot.last_message = message
      emit({ type: 'message.created', ts: nowIso(), botId: bot.id, message })
      return { message, delivered: true }
    },
    'messages.answer': (params) => {
      const bot = findBot(params.botId)
      if (!bot) throw rpcError(-32001, 'bot not found', 'bot_not_found')
      const list = state.messages.get(bot.id) ?? []
      const question = list.find((m) => m.id === params.messageId)
      if (!question) throw rpcError(-32002, 'message not found', 'message_not_found')
      if (question.kind !== 'question') throw rpcError(-32005, 'not a question', 'not_a_question')
      if (question.answered) throw rpcError(-32006, 'question already answered', 'question_answered')
      question.answered = true
      const message = { id: `m_u${++counter}`, ts: nowIso(), role: 'user', kind: 'text', text: params.text }
      list.push(message)
      state.messages.set(bot.id, list)
      bot.last_message = message
      emit({ type: 'message.created', ts: nowIso(), botId: bot.id, message, questionId: question.id })
      return { question: { ...question }, message, delivered: true }
    },
    'events.subscribe': () => ({ subscribed: true }),
  }

  const server = net.createServer((socket) => {
    sockets.add(socket)
    let buffer = ''
    let subscribed = false
    socket.setEncoding('utf8')
    socket.on('data', (chunk) => {
      buffer += chunk
      let index
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim()
        buffer = buffer.slice(index + 1)
        if (!line) continue
        let request
        try { request = JSON.parse(line) } catch { continue }
        const handler = handlers[request.method]
        if (!handler) {
          socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: request.id, error: rpcError(-32601, 'method not found', 'method_not_found') })}\n`)
          continue
        }
        try {
          const result = handler(request.params ?? {})
          if (request.method === 'events.subscribe' && !subscribed) {
            subscribed = true
            subscribers.add(socket)
          }
          socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: request.id, result })}\n`)
        } catch (error) {
          const payload = error && error.code ? error : rpcError(-32603, 'internal error', 'internal_error')
          const kind = payload.data?.kind ?? errorKinds[String(payload.code)]
          socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: request.id, error: { code: payload.code ?? -32603, message: payload.message ?? 'error', data: { kind } } })}\n`)
        }
      }
    })
    socket.on('close', () => {
      subscribers.delete(socket)
      sockets.delete(socket)
    })
    socket.on('error', () => {
      subscribers.delete(socket)
      sockets.delete(socket)
    })
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(endpoint, resolve)
  })

  return {
    endpoint,
    close: async () => {
      subscribers.clear()
      for (const socket of sockets) socket.destroy()
      sockets.clear()
      await new Promise((resolve) => server.close(resolve))
      if (process.platform !== 'win32') {
        try { unlinkSync(endpoint) } catch {}
      }
    },
  }
}
