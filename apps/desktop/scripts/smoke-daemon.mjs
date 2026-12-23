// 仅用于 smoke 截图/冒烟的临时 daemon（contracts M2 协议的最小实现，不进产品包）。
import net from 'node:net'
import { createHash } from 'node:crypto'
import { readFileSync, statSync, unlinkSync } from 'node:fs'
import { basename, join } from 'node:path'
import { tmpdir } from 'node:os'
import { makePng } from './smoke-image.mjs'

const PALETTE = ['#3ecf9a', '#9b5cf6', '#ec4fa0', '#3b82f6', '#3fbf6f', '#f97316', '#f2c14e', '#ef5f5f']
const AVATARS = ['blob-0', 'blob-1', 'blob-2', 'blob-3', 'blob-4']
const NAME_POOL = ['nimbus', 'willow', 'mochi', 'quartz', 'ember', 'juniper', 'sora', 'hazel']
const WORKSPACE_ROOT = 'C:/Users/me/odela-workspace'
const DATA_DIR = 'C:/Users/me/.odela'
const iso = (ms) => new Date(ms).toISOString()
const sha = (buffer) => createHash('sha256').update(buffer).digest('hex')
const randomId = () => `a_${Math.random().toString(16).slice(2, 14).padEnd(12, '0')}`

function createState() {
  const now = Date.now()
  const min = 60_000
  const png = makePng()
  const imageAttachment = {
    id: 'a_aaaa00000001',
    name: 'screenshot.png',
    mime: 'image/png',
    size: png.length,
    sha256: sha(png),
    kind: 'image',
  }
  const blobs = new Map([['odela/a_aaaa00000001', { buffer: png, mime: 'image/png' }]])
  const messages = new Map([
    [
      'odela',
      [
        { id: 'm_a1', ts: iso(now - 6 * min), role: 'bot', kind: 'text', text: '早上好，我是 odela。把要做的事发给我，我会安排 worker 去干，需要你拍板时再来找你。' },
        { id: 'm_a2', ts: iso(now - 5 * min), role: 'user', kind: 'text', text: '帮我更新一下发布页的续航文案。' },
        { id: 'm_a3', ts: iso(now - 4 * min), role: 'bot', kind: 'text', text: '我先确认一下产品规格，再给你方案。', attachments: [imageAttachment] },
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
    { id: 'odela', name: 'odela', color: '#3ecf9a', avatar: 'blob-4', workspace: `${WORKSPACE_ROOT}/odela`, agent: 'pi', terminal_ref: 't7', created_at: iso(now - 2 * 86400_000), status: 'working', last_message: lastOf('odela'), unread_count: 2, last_read_message_id: 'm_a2' },
    { id: 'b_nimbus', name: 'nimbus', color: '#9b5cf6', avatar: 'blob-1', workspace: `${WORKSPACE_ROOT}/nimbus`, agent: 'pi', terminal_ref: 't8', created_at: iso(now - 86400_000), status: 'blocked', last_message: lastOf('b_nimbus'), unread_count: 1, last_read_message_id: 'm_b1' },
  ]
  return { bots, messages, blobs, audit: { markRead: 0, search: 0, update: 0, import: 0, context: 0 } }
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
    for (const socket of subscribers) if (!socket.destroyed) socket.write(line)
  }
  const nowIso = () => iso(Date.now())
  const findBot = (idOrName) => state.bots.find((b) => b.id === idOrName) ?? state.bots.find((b) => b.name === idOrName)
  const rpcError = (code, message, kind) => ({ code, message, data: { kind } })
  const unreadFor = (bot) => {
    const list = state.messages.get(bot.id) ?? []
    const idx = list.findIndex((m) => m.id === bot.last_read_message_id)
    if (idx === -1) return 0
    return list.slice(idx + 1).filter((m) => m.role === 'bot').length
  }

  const handlers = {
    'config.get': () => ({ default_agent: 'pi', workspace_root: WORKSPACE_ROOT, data_dir: DATA_DIR }),
    'bots.list': () => ({ bots: state.bots.map((b) => ({ ...b })) }),
    'bots.suggest': () => {
      const existing = new Set(state.bots.map((b) => b.name))
      let name = NAME_POOL[suggestIndex % NAME_POOL.length]
      suggestIndex += 1
      while (existing.has(name)) name = `${NAME_POOL[suggestIndex % NAME_POOL.length]}-${suggestIndex}`
      return { name, color: PALETTE[suggestIndex % PALETTE.length], avatar: AVATARS[suggestIndex % AVATARS.length], workspace: `${WORKSPACE_ROOT}/${name}` }
    },
    'bots.create': (params) => {
      const name = typeof params.name === 'string' && params.name.trim() ? params.name.trim() : `bot-${botSeq}`
      if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(name)) throw rpcError(-32003, 'invalid bot name', 'invalid_bot_name')
      if (params.color !== undefined && !PALETTE.includes(params.color)) throw rpcError(-32004, 'invalid color', 'invalid_color')
      if (params.avatar !== undefined && !AVATARS.includes(params.avatar)) throw rpcError(-32602, 'invalid avatar', 'invalid_params')
      const bot = { id: `b_smoke${botSeq++}`, name, color: params.color ?? PALETTE[0], avatar: params.avatar ?? 'blob-0', workspace: `${WORKSPACE_ROOT}/${name}`, agent: 'pi', terminal_ref: `t${10 + botSeq}`, created_at: nowIso(), status: 'idle', last_message: null, unread_count: 0, last_read_message_id: null }
      state.bots.push(bot)
      state.messages.set(bot.id, [])
      emit({ type: 'bot.created', ts: nowIso(), bot })
      return { bot }
    },
    'bots.update': (params) => {
      const bot = findBot(params.id)
      if (!bot) throw rpcError(-32001, 'bot not found', 'bot_not_found')
      if (params.name === undefined && params.color === undefined && params.avatar === undefined) throw rpcError(-32602, 'no fields', 'invalid_params')
      if (params.name !== undefined) {
        if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(params.name)) throw rpcError(-32003, 'invalid bot name', 'invalid_bot_name')
        if (state.bots.some((b) => b.id !== bot.id && b.name === params.name)) throw rpcError(-32602, 'duplicate name', 'invalid_params')
        bot.name = params.name
      }
      if (params.color !== undefined) {
        if (!PALETTE.includes(params.color)) throw rpcError(-32004, 'invalid color', 'invalid_color')
        bot.color = params.color
      }
      if (params.avatar !== undefined) {
        if (!AVATARS.includes(params.avatar)) throw rpcError(-32602, 'invalid avatar', 'invalid_params')
        bot.avatar = params.avatar
      }
      state.audit.update += 1
      emit({ type: 'bot.updated', ts: nowIso(), bot: { ...bot } })
      return { bot: { ...bot } }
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
    'messages.context': (params) => {
      const bot = findBot(params.botId)
      if (!bot) throw rpcError(-32001, 'bot not found', 'bot_not_found')
      const list = state.messages.get(bot.id) ?? []
      const index = list.findIndex((m) => m.id === params.messageId)
      if (index === -1) throw rpcError(-32002, 'message not found', 'message_not_found')
      const limit = Math.max(1, Math.min(200, params.limit ?? 100))
      const half = Math.floor(limit / 2)
      const start = Math.max(0, Math.min(index - half, Math.max(0, list.length - limit)))
      state.audit.context += 1
      return { messages: list.slice(start, start + limit) }
    },
    'messages.markRead': (params) => {
      const bot = findBot(params.botId)
      if (!bot) throw rpcError(-32001, 'bot not found', 'bot_not_found')
      const list = state.messages.get(bot.id) ?? []
      if (params.upToMessageId !== undefined && !list.some((m) => m.id === params.upToMessageId)) {
        throw rpcError(-32002, 'message not found', 'message_not_found')
      }
      const lastId = params.upToMessageId ?? list.at(-1)?.id ?? null
      bot.last_read_message_id = lastId
      bot.unread_count = unreadFor(bot)
      state.audit.markRead += 1
      const result = { botId: bot.id, last_read_message_id: lastId, unread_count: bot.unread_count }
      emit({ type: 'bot.unread', ts: nowIso(), botId: bot.id, unreadCount: bot.unread_count, lastReadMessageId: lastId })
      return result
    },
    'messages.sendToBot': (params) => {
      const bot = findBot(params.botId)
      if (!bot) throw rpcError(-32001, 'bot not found', 'bot_not_found')
      const text = typeof params.text === 'string' ? params.text : ''
      if (!text.trim() && !(params.attachments?.length > 0)) throw rpcError(-32602, 'empty message', 'invalid_params')
      const attachments = (params.attachments ?? []).map((id) => findAttachment(bot.id, id)).filter(Boolean)
      const message = { id: `m_u${++counter}`, ts: nowIso(), role: 'user', kind: 'text', text, ...(attachments.length ? { attachments } : {}) }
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
      const text = typeof params.text === 'string' ? params.text : ''
      if (!text.trim() && !(params.attachments?.length > 0)) throw rpcError(-32602, 'empty answer', 'invalid_params')
      question.answered = true
      const attachments = (params.attachments ?? []).map((id) => findAttachment(bot.id, id)).filter(Boolean)
      const message = { id: `m_u${++counter}`, ts: nowIso(), role: 'user', kind: 'text', text, ...(attachments.length ? { attachments } : {}) }
      list.push(message)
      state.messages.set(bot.id, list)
      bot.last_message = message
      emit({ type: 'message.created', ts: nowIso(), botId: bot.id, message, questionId: question.id })
      return { question: { ...question }, message, delivered: true }
    },
    'search.query': (params) => {
      const query = typeof params.query === 'string' ? params.query.trim() : ''
      if (!query || query.length > 200) throw rpcError(-32602, 'invalid query', 'invalid_params')
      const lower = query.toLowerCase()
      let scope = state.bots
      if (params.botId !== undefined) {
        const bot = findBot(params.botId)
        if (!bot) throw rpcError(-32001, 'bot not found', 'bot_not_found')
        scope = [bot]
      }
      const bots = scope.filter((b) => b.name.toLowerCase().includes(lower)).slice(0, 20).map((b) => ({ ...b }))
      const hits = []
      for (const bot of scope) {
        for (const message of state.messages.get(bot.id) ?? []) {
          if (!message.text.toLowerCase().includes(lower)) continue
          const index = message.text.toLowerCase().indexOf(lower)
          const start = Math.max(0, index - 40)
          const raw = message.text.slice(start, start + 120).replace(/\s+/g, ' ').trim()
          const snippet = `${start > 0 ? '…' : ''}${raw}${start + 120 < message.text.length ? '…' : ''}`
          hits.push({ botId: bot.id, message, snippet })
        }
      }
      const limit = Math.max(1, Math.min(100, params.limit ?? 50))
      hits.sort((a, b) => (a.message.ts < b.message.ts ? 1 : a.message.ts > b.message.ts ? -1 : 0))
      state.audit.search += 1
      return { bots, messages: hits.slice(0, limit) }
    },
    'attachments.import': (params) => {
      const bot = findBot(params.botId)
      if (!bot) throw rpcError(-32001, 'bot not found', 'bot_not_found')
      if (typeof params.path !== 'string' || !params.path) throw rpcError(-32015, 'invalid path', 'attachment_invalid')
      let buffer
      try {
        const stat = statSync(params.path)
        if (!stat.isFile() || stat.size < 1 || stat.size > 20 * 1024 * 1024) throw new Error('bad')
        buffer = readFileSync(params.path)
      } catch {
        throw rpcError(-32015, 'invalid file', 'attachment_invalid')
      }
      const isPng = buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      const mime = isPng ? 'image/png' : 'text/plain'
      const id = randomId()
      const attachment = { id, name: basename(params.path), mime, size: buffer.length, sha256: sha(buffer), kind: isPng ? 'image' : 'file' }
      state.blobs.set(`${bot.id}/${id}`, { buffer, mime })
      state.audit.import += 1
      return { attachment }
    },
    'attachments.read': (params) => {
      const blob = state.blobs.get(`${params.botId}/${params.attachmentId}`)
      if (!blob) throw rpcError(-32010, 'attachment not found', 'attachment_not_found')
      const offset = params.offset ?? 0
      const limit = params.limit ?? 512 * 1024
      const slice = blob.buffer.subarray(offset, offset + limit)
      return { data: slice.toString('base64'), offset, size: blob.buffer.length, eof: offset + slice.length >= blob.buffer.length, mime: blob.mime }
    },
    'attachments.discard': (params) => {
      const key = `${params.botId}/${params.attachmentId}`
      if (!state.blobs.has(key)) throw rpcError(-32010, 'attachment not found', 'attachment_not_found')
      state.blobs.delete(key)
      return { discarded: true }
    },
    'events.subscribe': () => ({ subscribed: true }),
  }
  function findAttachment(botId, attachmentId) {
    const blob = state.blobs.get(`${botId}/${attachmentId}`)
    if (!blob) return null
    for (const list of state.messages.values()) {
      for (const message of list) {
        const found = message.attachments?.find((a) => a.id === attachmentId)
        if (found) return found
      }
    }
    return null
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
          socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: request.id, error: { code: payload.code ?? -32603, message: payload.message ?? 'error', data: { kind: payload.data?.kind } } })}\n`)
        }
      }
    })
    socket.on('close', () => { subscribers.delete(socket); sockets.delete(socket) })
    socket.on('error', () => { subscribers.delete(socket); sockets.delete(socket) })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(endpoint, resolve)
  })
  return {
    endpoint,
    getAudit: () => ({ ...state.audit }),
    getBot: (id) => state.bots.find((b) => b.id === id),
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
