#!/usr/bin/env node
// R3 R2 端到端验收：真实 odelad + 真实 hc + 本机 pi（隔离临时目录/socket）验证
// 未读/已读、附件、头像/编辑、搜索/上下文、事件；不读终端屏幕、不伪造模型自主回复。
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { makePng } from '../apps/desktop/scripts/smoke-image.mjs'
import { E2EContext, createReporter, expect, tail, waitFor, writeFixture } from './e2e-r2-harness.mjs'

const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const AVATARS = ['blob-0', 'blob-1', 'blob-2', 'blob-3', 'blob-4']
const ctx = new E2EContext('r2', { withHcTap: true })
const reporter = createReporter('e2e-r2')

async function main() {
  let failure = null
  let defaultBot = null
  let peer = null
  let peerOriginal = null
  let callTool = null
  let msg1 = null
  let questionMsg = null
  let msg2 = null
  let userMsg = null
  let peerMsg = null
  let pngAtt = null

  try {
    await reporter.step('1', '构建真实 odelad/odela 并启动隔离 daemon（hc 协议 tap 透明转发真实 hc/pi）', async () => {
      ctx.buildGo()
      ctx.startHc()
      ctx.startDaemon()
      await ctx.waitDaemonReady(120000)
      return `data=${ctx.dataDir}, workspace=${ctx.workspaceRoot}, socket=${ctx.socketPath}, hcTap=${ctx.hcTapDir ? 'on' : 'off'}`
    })

    await reporter.step('2', '首启默认 Bot（真实 hc pi）+ bots.suggest avatar 无副作用 + CLI 新建 peer Bot', async () => {
      defaultBot = await waitFor(async () => {
        const bot = (await ctx.rpc('bots.list')).bots.find((b) => b.id === 'odela')
        return bot && bot.status === 'idle' ? bot : null
      }, 30000, 200, '默认 Bot odela idle')
      expect(defaultBot.name === 'odela' && defaultBot.agent === 'pi', `默认 Bot 字段=${JSON.stringify(defaultBot)}`)
      expect(defaultBot.workspace === join(ctx.workspaceRoot, 'odela') && existsSync(defaultBot.workspace), `默认 workspace=${defaultBot.workspace}`)
      expect(AVATARS.includes(defaultBot.avatar), `默认 avatar=${defaultBot.avatar}`)
      expect(defaultBot.unread_count === 0 && defaultBot.last_read_message_id === null, `默认未读字段=${JSON.stringify({ u: defaultBot.unread_count, last: defaultBot.last_read_message_id })}`)
      ctx.trackedTerminals.add(defaultBot.terminal_ref)
      const term = await ctx.waitHcPi(defaultBot.terminal_ref, 30000, true)
      expect(term.cwd === defaultBot.workspace && term.labels?.odela === 'managed' && term.labels?.['odela.bot'] === 'odela', `hc 终端=${JSON.stringify({ cwd: term.cwd, labels: term.labels })}`)
      const cfg = await ctx.rpc('config.get')
      expect(cfg.default_agent === 'pi' && cfg.workspace_root === ctx.workspaceRoot && cfg.data_dir === ctx.dataDir, `config=${JSON.stringify(cfg)}`)
      const before = (await ctx.rpc('bots.list')).bots.length
      const sug = await ctx.rpc('bots.suggest', {})
      expect(/^[a-z0-9][a-z0-9_-]{0,31}$/.test(sug.name) && AVATARS.includes(sug.avatar), `suggest=${JSON.stringify(sug)}`)
      expect(sug.workspace === join(ctx.workspaceRoot, sug.name) && !existsSync(sug.workspace), 'suggest 不应创建目录')
      expect((await ctx.rpc('bots.list')).bots.length === before, 'suggest 不应创建 Bot')
      peer = ctx.cli(['bots', 'new', '--name', 'r2peer', '--color', '#9b5cf6', '--avatar', 'blob-2']).bot
      expect(peer.id !== 'odela' && peer.name === 'r2peer' && peer.color === '#9b5cf6' && peer.avatar === 'blob-2' && peer.agent === 'pi', `peer 创建字段=${JSON.stringify(peer)}`)
      expect(peer.workspace === join(ctx.workspaceRoot, 'r2peer') && existsSync(peer.workspace) && peer.unread_count === 0 && peer.last_read_message_id === null, 'peer workspace/未读字段异常')
      ctx.trackedTerminals.add(peer.terminal_ref)
      const pterm = await ctx.waitHcPi(peer.terminal_ref, 45000, true)
      expect(pterm.cwd === peer.workspace && pterm.labels?.['odela.bot'] === peer.id, 'peer hc 终端 cwd/labels 异常')
      peerOriginal = { ...peer }
      return `odela terminal=${defaultBot.terminal_ref} avatar=${defaultBot.avatar}; peer=${peer.name}/${peer.id} avatar=${peer.avatar} terminal=${peer.terminal_ref}; suggest avatar=${sug.avatar}`
    })

    await reporter.step('3', '真实 odela mcp：unread_count 只计 bot → CLI read/markRead → bot.unread 事件顺序', async () => {
      const events = await ctx.startEvents()
      const mcp = await ctx.initMcp('odela')
      callTool = mcp.callTool
      const toolNames = mcp.tools.map((t) => t.name).sort()
      expect(JSON.stringify(toolNames) === JSON.stringify(['ask_user', 'create_bot', 'delete_bot', 'get_bot', 'get_messages', 'list_bots', 'send_to_bot', 'send_to_user']), `tools=${toolNames}`)
      expect(Boolean(mcp.tools.find((t) => t.name === 'send_to_user')?.inputSchema?.properties?.attachments), 'send_to_user schema 缺 attachments')
      msg1 = (await callTool('send_to_user', { text: 'R2 unread bot text 1' })).message
      expect(msg1.role === 'bot' && msg1.kind === 'text', 'send_to_user 消息异常')
      let ob = (await ctx.rpc('bots.get', { id: 'odela' })).bot
      expect(ob.unread_count === 1 && ob.last_read_message_id === null, `unread1=${JSON.stringify({ u: ob.unread_count, last: ob.last_read_message_id })}`)
      questionMsg = (await callTool('ask_user', { question: 'R2 unread question?', options: ['是', '否'] })).message
      expect(questionMsg.role === 'bot' && questionMsg.kind === 'question' && questionMsg.answered === false && questionMsg.options?.length === 2, 'ask_user 消息异常')
      ob = (await ctx.rpc('bots.get', { id: 'odela' })).bot
      expect(ob.unread_count === 2, `unread2=${ob.unread_count}`)
      msg2 = (await callTool('send_to_user', { text: 'R2SearchTarget 发布文案更新' })).message
      ob = (await ctx.rpc('bots.get', { id: 'odela' })).bot
      expect(ob.unread_count === 3, `unread3=${ob.unread_count}`)
      await waitFor(async () => { const t = await ctx.hcGet(defaultBot.terminal_ref); return Date.now() - (t.created_ms ?? 0) >= 12000 ? t : null }, 25000, 300, 'hc 终端启动输出 settle >=12s')
      userMsg = ctx.cli(['send', 'odela', 'R2 user send no unread'], { timeout: 160000 })
      expect(userMsg.delivered === true, `CLI send delivered=${userMsg.delivered}`)
      ob = (await ctx.rpc('bots.get', { id: 'odela' })).bot
      expect(ob.unread_count === 3, `user 不应计入未读 unread=${ob.unread_count}`)
      await waitFor(() => events.some((e) => e.type === 'bot.unread' && e.botId === 'odela' && e.unreadCount === 3), 5000, 100, 'bot.unread count=3')
      const iCreated = events.findIndex((e) => e.type === 'message.created' && e.message?.id === msg2.id)
      const iUnread = events.findIndex((e, i) => i > iCreated && e.type === 'bot.unread' && e.botId === 'odela' && e.unreadCount === 3)
      expect(iCreated >= 0 && iUnread > iCreated, `事件顺序异常 created=${iCreated} unread=${iUnread}`)
      for (const id of [msg1.id, questionMsg.id, msg2.id]) expect(events.some((e) => e.type === 'message.created' && e.message?.id === id), `缺 message.created ${id}`)
      const partial = ctx.cli(['read', 'odela', '--up-to', msg1.id])
      expect(partial.botId === 'odela' && partial.last_read_message_id === msg1.id && partial.unread_count === 2, `partial markRead=${JSON.stringify(partial)}`)
      await waitFor(() => events.some((e) => e.type === 'bot.unread' && e.botId === 'odela' && e.unreadCount === 2 && e.lastReadMessageId === msg1.id), 5000, 100, 'bot.unread partial')
      const full = ctx.cli(['read', 'odela'])
      expect(full.unread_count === 0 && full.last_read_message_id === userMsg.message.id, `full markRead=${JSON.stringify(full)}`)
      const readFile = join(ctx.dataDir, 'bots', 'odela', 'read.json')
      expect(existsSync(readFile), 'read.json 未写入')
      const readState = JSON.parse(readFileSync(readFile, 'utf8'))
      expect(readState.last_read_message_id === userMsg.message.id && typeof readState.updated_at === 'string', `read.json=${JSON.stringify(readState)}`)
      const full2 = await ctx.rpc('messages.markRead', { botId: 'odela' })
      expect(full2.unread_count === 0 && full2.last_read_message_id === userMsg.message.id, `幂等 markRead=${JSON.stringify(full2)}`)
      await ctx.expectRpcError('messages.markRead', { botId: 'odela', upToMessageId: 'm_ffffffffffff' }, -32002, 'message_not_found')
      const cbo = ctx.cli(['bots', 'ls']).bots.find((b) => b.id === 'odela')
      expect(cbo.unread_count === 0 && cbo.last_read_message_id === userMsg.message.id, 'CLI bots ls 未读字段不一致')
      peerMsg = (await callTool('send_to_user', { bot: peer.id, text: 'R2 peer unread 1' })).message
      const pb = (await ctx.rpc('bots.get', { id: peer.id })).bot
      expect(pb.unread_count === 1 && pb.last_read_message_id === null, `peer unread=${JSON.stringify({ u: pb.unread_count, last: pb.last_read_message_id })}`)
      const peerRead = ctx.cli(['read', 'r2peer'])
      expect(peerRead.botId === peer.id && peerRead.unread_count === 0 && peerRead.last_read_message_id === peerMsg.id, `peer read=${JSON.stringify(peerRead)}`)
      return `unread 0→1→2→3→partial 2→full 0(幂等); msg=${msg1.id}/${questionMsg.id}/${msg2.id}; message.created→bot.unread 顺序正确; peer unread 1→0`
    })

    await reporter.step('4', '附件：CLI/MCP 导入→元数据/分块 sha256/wire 无主机路径/纯附件/投递文本 tap/校验错误/discard', async () => {
      const pngData = makePng()
      const pngPath = writeFixture(ctx.fixturesDir, 'shot.png', pngData)
      const noteText = 'R2 attachment note text\n'
      const notePath = writeFixture(ctx.fixturesDir, 'note.txt', noteText)
      const htmlPath = writeFixture(ctx.fixturesDir, 'evil.html', '<html><script>alert(1)</script></html>')
      const emptyPath = writeFixture(ctx.fixturesDir, 'empty.txt', Buffer.alloc(0))
      const largePath = writeFixture(ctx.fixturesDir, 'large.txt', Buffer.from('x'))
      truncateSync(largePath, 20 * 1024 * 1024 + 1)
      const missingPath = join(ctx.fixturesDir, 'missing.txt')

      const sent = ctx.cli(['send', 'odela', 'R2 附件消息', '--attach', pngPath], { timeout: 160000 })
      expect(sent.delivered === true && sent.message.text === 'R2 附件消息', `附件 send=${JSON.stringify({ delivered: sent.delivered, text: sent.message?.text })}`)
      pngAtt = sent.message.attachments?.[0]
      expect(Boolean(pngAtt) && /^a_[0-9a-f]{12}$/.test(pngAtt.id) && pngAtt.name === 'shot.png' && pngAtt.mime === 'image/png' && pngAtt.kind === 'image' && pngAtt.size === pngData.length && pngAtt.sha256 === sha256(pngData), `附件元数据=${JSON.stringify(pngAtt)}`)
      expect(Object.keys(pngAtt).sort().join(',') === 'id,kind,mime,name,sha256,size', `附件字段=${Object.keys(pngAtt)}`)
      const attDir = join(ctx.dataDir, 'bots', 'odela', 'attachments', pngAtt.id)
      expect(existsSync(join(attDir, 'meta.json')) && existsSync(join(attDir, 'blob')), '附件未落盘')
      expect(readFileSync(join(attDir, 'blob')).equals(pngData), '附件 blob 不一致')
      expect(!readFileSync(join(attDir, 'meta.json'), 'utf8').includes(ctx.fixturesDir), 'meta.json 泄漏来源路径')

      const wireMsg = (await ctx.rpc('messages.list', { botId: 'odela' })).messages.find((m) => m.id === sent.message.id)
      expect(wireMsg?.attachments?.length === 1, 'messages.list 缺附件元数据')
      const wireText = JSON.stringify(wireMsg)
      expect(!wireText.includes(ctx.dataDir) && !wireText.includes(ctx.fixturesDir) && !wireText.includes('blob'), `wire 泄漏主机路径: ${wireText}`)
      const mcpMsgs = await callTool('get_messages', { bot: 'odela', limit: 50 })
      const mcpMsg = mcpMsgs.messages.find((m) => m.id === sent.message.id)
      expect(mcpMsg?.attachments?.[0]?.id === pngAtt.id && !JSON.stringify(mcpMsg).includes(ctx.dataDir) && !JSON.stringify(mcpMsg).includes(ctx.fixturesDir), 'MCP get_messages 附件/路径异常')

      const chunks = []
      let offset = 0
      let last = null
      for (let i = 0; i < 100; i += 1) {
        last = await ctx.rpc('attachments.read', { botId: 'odela', attachmentId: pngAtt.id, offset, limit: 1024 })
        expect(last.offset === offset && last.size === pngData.length && last.mime === 'image/png', `read chunk=${JSON.stringify(last)}`)
        const buf = Buffer.from(last.data, 'base64')
        chunks.push(buf); offset += buf.length
        if (last.eof) break
      }
      expect(last?.eof === true && offset === pngData.length && sha256(Buffer.concat(chunks)) === pngAtt.sha256, '分块读取 sha256/eof 不一致')
      await ctx.expectRpcError('attachments.read', { botId: 'odela', attachmentId: 'a_ffffffffffff' }, -32010, 'attachment_not_found')
      await ctx.expectRpcError('attachments.read', { botId: 'odela', attachmentId: pngAtt.id, offset: pngData.length + 10 }, -32602, 'invalid_params')
      await ctx.expectRpcError('attachments.read', { botId: 'odela', attachmentId: pngAtt.id, limit: 1048577 }, -32602, 'invalid_params')
      await ctx.expectRpcError('attachments.read', { botId: peer.id, attachmentId: pngAtt.id }, -32010, 'attachment_not_found')

      const blobPath = join(ctx.dataDir, 'bots', 'odela', 'attachments', pngAtt.id, 'blob')
      const expectedSend = `R2 附件消息\n\n[附件] shot.png → ${blobPath}`
      await waitFor(() => ctx.readHcTapRequests().some((r) => r.method === 'terminal.send' && r.params?.terminal === defaultBot.terminal_ref && r.params?.text === expectedSend), 5000, 150, 'hc terminal.send 附件投递文本')
      const pure = ctx.cli(['send', 'odela', '--attach', notePath], { timeout: 160000 })
      const pureAtt = pure.message?.attachments?.[0]
      expect(pure.delivered === true && pure.message.text === '' && pureAtt?.name === 'note.txt' && pureAtt.mime === 'text/plain' && pureAtt.kind === 'file', `纯附件 send=${JSON.stringify(pure.message)}`)
      const pureBlob = join(ctx.dataDir, 'bots', 'odela', 'attachments', pureAtt.id, 'blob')
      await waitFor(() => ctx.readHcTapRequests().some((r) => r.method === 'terminal.send' && r.params?.terminal === defaultBot.terminal_ref && r.params?.text === `[附件] note.txt → ${pureBlob}`), 5000, 150, 'hc 纯附件投递文本')

      const beforeU = (await ctx.rpc('bots.get', { id: 'odela' })).bot.unread_count
      const suAtt = (await callTool('send_to_user', { text: 'R2 MCP 附件回报', attachments: [pngPath] })).message
      expect(suAtt.role === 'bot' && suAtt.attachments?.[0]?.kind === 'image' && suAtt.attachments[0].name === 'shot.png' && suAtt.attachments[0].id !== pngAtt.id, `MCP send_to_user 附件=${JSON.stringify(suAtt)}`)
      const suPure = (await callTool('send_to_user', { text: '', attachments: [notePath] })).message
      expect(suPure.text === '' && suPure.attachments?.[0]?.name === 'note.txt' && suPure.attachments[0].kind === 'file', 'MCP 纯附件 send_to_user 失败')
      const askAtt = (await callTool('ask_user', { question: 'R2 MCP 附件提问？', options: ['好', '不好'], attachments: [notePath] })).message
      expect(askAtt.kind === 'question' && askAtt.text === 'R2 MCP 附件提问？' && askAtt.attachments?.[0]?.name === 'note.txt', 'MCP ask_user 附件失败')
      const afterU = (await ctx.rpc('bots.get', { id: 'odela' })).bot.unread_count
      expect(afterU === beforeU + 3, `MCP 附件 bot 消息未读增量=${beforeU}->${afterU}`)
      const allWire = JSON.stringify((await ctx.rpc('messages.list', { botId: 'odela', limit: 1000 })).messages)
      const allMcp = JSON.stringify(await callTool('get_messages', { bot: 'odela', limit: 1000 }))
      expect(!allWire.includes(ctx.dataDir) && !allWire.includes(ctx.fixturesDir), 'messages.list 泄漏主机路径')
      expect(!allMcp.includes(ctx.dataDir) && !allMcp.includes(ctx.fixturesDir), 'MCP get_messages 泄漏主机路径')

      await ctx.expectRpcError('attachments.import', { botId: 'odela', path: htmlPath }, -32011, 'unsupported_attachment_type')
      await ctx.expectRpcError('attachments.import', { botId: 'odela', path: largePath }, -32012, 'attachment_too_large')
      await ctx.expectRpcError('attachments.import', { botId: 'odela', path: emptyPath }, -32015, 'attachment_invalid')
      await ctx.expectRpcError('attachments.import', { botId: 'odela', path: missingPath }, -32015, 'attachment_invalid')
      await ctx.expectRpcError('attachments.import', { botId: 'odela', path: 'relative-note.txt' }, -32015, 'attachment_invalid')
      await ctx.expectRpcError('attachments.import', { botId: 'odela', path: ctx.fixturesDir }, -32015, 'attachment_invalid')
      let linkPath = null
      try { linkPath = join(ctx.fixturesDir, 'link.txt'); symlinkSync(notePath, linkPath) }
      catch (err) { reporter.record('4-symlink', '符号链接附件拒绝', 'NOTE', `无法创建 symlink（${err.code ?? err.message}），由 core 单测覆盖`) }
      if (linkPath) {
        await ctx.expectRpcError('attachments.import', { botId: 'odela', path: linkPath }, -32015, 'attachment_invalid')
        reporter.record('4-symlink', '符号链接附件拒绝', 'PASS', 'symlink 导入被拒绝 -32015')
      }
      await ctx.expectRpcError('messages.sendToBot', { botId: 'odela', text: 'x', attachments: Array.from({ length: 11 }, () => pngAtt.id) }, -32013, 'too_many_attachments')
      await ctx.expectRpcError('messages.sendToBot', { botId: 'odela', text: 'x', attachments: [pngAtt.id, pngAtt.id] }, -32602, 'invalid_params')
      await ctx.expectRpcError('messages.sendToBot', { botId: 'odela', text: 'x', attachments: ['a_ffffffffffff'] }, -32010, 'attachment_not_found')
      await ctx.expectRpcError('messages.sendToBot', { botId: 'odela', text: 'x', attachments: ['bad'] }, -32602, 'invalid_params')
      await ctx.expectRpcError('messages.sendToBot', { botId: 'odela', text: '' }, -32602, 'invalid_params')
      await ctx.expectRpcError('messages.sendToUser', { botId: 'odela', text: '   ' }, -32602, 'invalid_params')
      await ctx.expectRpcError('messages.askUser', { botId: 'odela', text: '   ', attachments: [pngAtt.id] }, -32602, 'invalid_params')
      const unused = await ctx.rpc('attachments.import', { botId: 'odela', path: notePath })
      const unusedDir = join(ctx.dataDir, 'bots', 'odela', 'attachments', unused.attachment.id)
      expect(existsSync(unusedDir), '未引用附件目录不存在')
      const disc = await ctx.rpc('attachments.discard', { botId: 'odela', attachmentId: unused.attachment.id })
      expect(disc.discarded === true && !existsSync(unusedDir), 'discard 未删除目录')
      await ctx.expectRpcError('attachments.discard', { botId: 'odela', attachmentId: unused.attachment.id }, -32010, 'attachment_not_found')
      await ctx.expectRpcError('attachments.discard', { botId: 'odela', attachmentId: pngAtt.id }, -32014, 'attachment_in_use')
      return `png=${pngAtt.id} sha256=${pngAtt.sha256.slice(0, 12)}… 分块读取一致; 投递文本 tap 含 [附件] name → blob; 纯附件 text='' 通过; -32011/-32012/-32013/-32014/-32015/-32010 与 discard 通过; wire/MCP 无主机路径`
    })

    await reporter.step('5', '头像/编辑：bots.update 改名/色/avatar → bot.updated；冲突/非法校验；id/workspace/terminal_ref 不变', async () => {
      const events = ctx.eventStream.events
      const before = { ...peer }
      const updated = ctx.cli(['bots', 'edit', peer.id, '--name', 'r2peer-renamed', '--color', '#ef5f5f', '--avatar', 'blob-4']).bot
      expect(updated.id === peer.id && updated.name === 'r2peer-renamed' && updated.color === '#ef5f5f' && updated.avatar === 'blob-4', `updated=${JSON.stringify(updated)}`)
      for (const key of ['workspace', 'terminal_ref', 'agent', 'created_at']) expect(updated[key] === before[key], `${key} 改变: ${before[key]} -> ${updated[key]}`)
      expect(existsSync(updated.workspace), '改名后 workspace 丢失')
      const term = await ctx.hcGet(updated.terminal_ref)
      expect(term.state === 'live' && term.labels?.['odela.bot'] === peer.id, `改名后 hc 终端=${JSON.stringify({ state: term.state, labels: term.labels })}`)
      await waitFor(() => events.some((e) => e.type === 'bot.updated' && e.bot?.id === peer.id && e.bot.name === 'r2peer-renamed' && e.bot.avatar === 'blob-4'), 5000, 100, 'bot.updated 事件')
      const listed = ctx.cli(['bots', 'ls']).bots.find((b) => b.id === peer.id)
      expect(listed?.name === 'r2peer-renamed' && listed.avatar === 'blob-4' && listed.color === '#ef5f5f', 'bots ls 未刷新')
      expect((await ctx.rpc('bots.get', { id: 'r2peer-renamed' })).bot.id === peer.id, '新名字解析失败')
      await ctx.expectRpcError('bots.get', { id: 'r2peer' }, -32001, 'bot_not_found')
      await ctx.expectRpcError('bots.update', { id: peer.id, name: 'odela' }, -32602, 'invalid_params')
      await ctx.expectRpcError('bots.update', { id: peer.id, name: 'Bad Name' }, -32003, 'invalid_bot_name')
      await ctx.expectRpcError('bots.update', { id: peer.id, color: 'red' }, -32004, 'invalid_color')
      await ctx.expectRpcError('bots.update', { id: peer.id, avatar: 'blob-9' }, -32602, 'invalid_params')
      await ctx.expectRpcError('bots.update', { id: peer.id }, -32602, 'invalid_params')
      const retained = (await ctx.rpc('bots.get', { id: peer.id })).bot
      expect(retained.name === 'r2peer-renamed' && retained.color === '#ef5f5f' && retained.avatar === 'blob-4' && retained.workspace === before.workspace && retained.terminal_ref === before.terminal_ref, '失败更新后字段未保留')
      peer = { ...peer, ...retained }
      return `peer id=${peer.id} name r2peer→r2peer-renamed, color=#ef5f5f avatar=blob-4, workspace/terminal_ref 不变; bot.updated 事件收到; 重名 -32602/非法名 -32003/非法色 -32004/非法 avatar -32602`
    })

    await reporter.step('6', '搜索/上下文：search.query（Bot 名/消息文本/大小写/字面子串/snippet）与 messages.context 定位字段', async () => {
      const targetText = 'R2SearchTarget literal a.b [x] (y)+ 发布文案更新'
      const targetMsg = (await callTool('send_to_user', { text: targetText })).message
      await waitFor(() => ctx.eventStream.events.some((e) => e.type === 'message.created' && e.message?.id === targetMsg.id), 3000, 100, 'search target message.created')
      const res = await ctx.rpc('search.query', { query: 'r2searchtarget' })
      expect(res.messages.length >= 2, `search 命中数=${res.messages.length}`)
      const first = res.messages[0]
      expect(first.botId === 'odela' && first.message?.id === targetMsg.id && typeof first.snippet === 'string' && first.snippet.toLowerCase().includes('r2searchtarget'), `首条 hit=${JSON.stringify(first)}`)
      for (let i = 1; i < res.messages.length; i += 1) expect(res.messages[i - 1].message.ts >= res.messages[i].message.ts, 'search 未按 ts 降序')
      expect(first.snippet.length <= 120, `snippet 超长=${first.snippet.length}`)
      const lit = await ctx.rpc('search.query', { query: 'r2searchtarget literal a.b [x] (y)+' })
      expect(lit.messages.some((h) => h.message.id === targetMsg.id), 'literal 字面子串匹配失败')
      const noRegex = await ctx.rpc('search.query', { query: 'R2SearchTarget.*发布' })
      expect(noRegex.messages.length === 0, `不应解释正则/通配符: ${JSON.stringify(noRegex.messages)}`)
      const cliSearch = ctx.cli(['search', 'r2searchtarget', '--bot', 'odela', '--limit', '1'])
      expect(cliSearch.messages.length === 1 && cliSearch.messages[0].message.id === targetMsg.id, `CLI search=${JSON.stringify(cliSearch.messages)}`)
      const botSearch = await ctx.rpc('search.query', { query: 'RENAMED' })
      expect(botSearch.bots.some((b) => b.id === peer.id && b.name === 'r2peer-renamed'), `bots 搜索=${JSON.stringify(botSearch.bots.map((b) => b.name))}`)
      await ctx.expectRpcError('search.query', { query: '   ' }, -32602, 'invalid_params')
      await ctx.expectRpcError('search.query', { query: 'x'.repeat(201) }, -32602, 'invalid_params')
      await ctx.expectRpcError('search.query', { query: 'x', botId: 'nope' }, -32001, 'bot_not_found')
      await ctx.expectRpcError('search.query', { query: 'x', limit: 0 }, -32602, 'invalid_params')
      await ctx.expectRpcError('search.query', { query: 'x', limit: 101 }, -32602, 'invalid_params')
      const full = (await ctx.rpc('messages.list', { botId: 'odela', limit: 1000 })).messages
      expect(full.some((m) => m.id === msg2.id), 'timeline 缺少 msg2')
      const contextRes = await ctx.rpc('messages.context', { botId: 'odela', messageId: msg2.id, limit: 3 })
      const ctxIds = contextRes.messages.map((m) => m.id)
      expect(ctxIds.length <= 3 && ctxIds.includes(msg2.id), `context=${JSON.stringify(ctxIds)}`)
      const positions = ctxIds.map((id) => full.findIndex((m) => m.id === id))
      expect(positions.every((p) => p >= 0), 'context 含未知消息')
      for (let i = 1; i < positions.length; i += 1) expect(positions[i] === positions[i - 1] + 1, `context 非连续: ${positions}`)
      expect(contextRes.messages.every((m) => typeof m.id === 'string' && typeof m.role === 'string' && typeof m.kind === 'string' && typeof m.text === 'string'), 'context 消息字段缺失')
      await ctx.expectRpcError('messages.context', { botId: 'odela', messageId: 'm_ffffffffffff' }, -32002, 'message_not_found')
      await ctx.expectRpcError('messages.context', { botId: 'odela', messageId: msg2.id, limit: 0 }, -32602, 'invalid_params')
      await ctx.expectRpcError('messages.context', { botId: 'odela', messageId: msg2.id, limit: 201 }, -32602, 'invalid_params')
      return `query r2searchtarget hits=${res.messages.length} first=${first.message.id} snippet=${JSON.stringify(first.snippet)}; 字面子串通过/正则不通配; context=${ctxIds.length} 连续含目标=${msg2.id}; Bot 名搜索命中 r2peer-renamed`
    })

    await reporter.step('7', '缺失/损坏 read.json 容错 + daemon 重启：迁移旧历史为已读、消息历史保留、终端对账', async () => {
      const beforeMsgs = (await ctx.rpc('messages.list', { botId: 'odela', limit: 1000 })).messages
      const beforeRef = (await ctx.rpc('bots.get', { id: 'odela' })).bot.terminal_ref
      const beforePeerRef = (await ctx.rpc('bots.get', { id: peer.id })).bot.terminal_ref
      ctx.closeEvents()
      await ctx.stopDaemon()
      const odelaRead = join(ctx.dataDir, 'bots', 'odela', 'read.json')
      const peerRead = join(ctx.dataDir, 'bots', peer.id, 'read.json')
      expect(existsSync(odelaRead) && existsSync(peerRead), '测试前 read.json 应存在')
      rmSync(odelaRead, { force: true })
      writeFileSync(peerRead, '{corrupt-read-json')
      ctx.startDaemon()
      await ctx.waitDaemonReady(120000)
      const afterBot = await waitFor(async () => {
        const bot = (await ctx.rpc('bots.get', { id: 'odela' })).bot
        return bot.terminal_ref && bot.status !== null ? bot : null
      }, 30000, 200, '重启后 odela Bot')
      ctx.trackedTerminals.add(afterBot.terminal_ref)
      const term = await ctx.waitHcPi(afterBot.terminal_ref, 30000, false)
      const afterMsgs = (await ctx.rpc('messages.list', { botId: 'odela', limit: 1000 })).messages
      expect(afterMsgs.map((m) => m.id).join(',') === beforeMsgs.map((m) => m.id).join(','), `重启后历史变化 ${beforeMsgs.length}->${afterMsgs.length}`)
      const lastId = afterMsgs.at(-1).id
      const odelaState = JSON.parse(readFileSync(odelaRead, 'utf8'))
      expect(odelaState.last_read_message_id === lastId && typeof odelaState.updated_at === 'string', `缺失 read.json 迁移=${JSON.stringify(odelaState)}`)
      const peerAfter = await waitFor(async () => {
        const bot = (await ctx.rpc('bots.get', { id: peer.id })).bot
        return bot.terminal_ref ? bot : null
      }, 30000, 200, '重启后 peer Bot')
      ctx.trackedTerminals.add(peerAfter.terminal_ref)
      const peerLast = (await ctx.rpc('messages.list', { botId: peer.id, limit: 1000 })).messages.at(-1)?.id ?? null
      const peerState = JSON.parse(readFileSync(peerRead, 'utf8'))
      expect(peerState.last_read_message_id === peerLast && typeof peerState.updated_at === 'string', `损坏 read.json 迁移=${JSON.stringify(peerState)}`)
      expect(odelaState.last_read_message_id !== null && afterBot.unread_count === 0 && peerAfter.unread_count === 0, `迁移后未读=${afterBot.unread_count}/${peerAfter.unread_count}`)
      const pterm = await ctx.waitHcPi(peerAfter.terminal_ref, 30000, false)
      expect(pterm.state === 'live', '重启后 peer 终端非 live')
      await ctx.startEvents()
      reporter.record('7a', '缺失 read.json（旧 Bot）与损坏 read.json 容错', 'PASS', `odela 迁移 last_read=${lastId} unread=0；peer 损坏重建 last_read=${peerLast} unread=0`)
      return `重启前后消息=${afterMsgs.length} 条一致; odela terminal_ref ${beforeRef}->${afterBot.terminal_ref}(${afterBot.terminal_ref === beforeRef ? '复用' : '重拉'}); peer ${beforePeerRef}->${peerAfter.terminal_ref}; hc=${term.state}/${term.status?.app}/${term.status?.state}`
    })

    await reporter.step('8', 'user/system 不计未读（真实 hc 停止触发 system notice）+ 删除 Bot 清理附件/记录/目录/终端', async () => {
      const peerAtt = await ctx.rpc('attachments.import', { botId: peer.id, path: join(ctx.fixturesDir, 'note.txt') })
      const peerAttDir = join(ctx.dataDir, 'bots', peer.id, 'attachments', peerAtt.attachment.id)
      expect(existsSync(join(peerAttDir, 'blob')), 'peer 附件未落盘')
      await callTool('send_to_user', { bot: peer.id, text: 'R2 peer unread before stop' })
      let pb = (await ctx.rpc('bots.get', { id: peer.id })).bot
      expect(pb.unread_count === 1, `peer unread=${pb.unread_count}`)
      await ctx.hc.request('terminal.kill', { terminal: pb.terminal_ref }, 10000)
      await waitFor(async () => {
        try { return (await ctx.hcGet(pb.terminal_ref)).state === 'finished' }
        catch { return true }
      }, 8000, 150, 'peer terminal finished')
      const deadSend = ctx.cli(['send', peer.id, 'R2 user while terminal dead'], { timeout: 160000 })
      expect(deadSend.delivered === false && deadSend.notice?.role === 'system' && deadSend.notice?.kind === 'text', `dead send=${JSON.stringify({ delivered: deadSend.delivered, notice: deadSend.notice })}`)
      const peerMsgs = (await ctx.rpc('messages.list', { botId: peer.id })).messages
      expect(peerMsgs.some((m) => m.role === 'system' && m.id === deadSend.notice.id), 'system notice 未写时间线')
      expect(peerMsgs.some((m) => m.role === 'user' && m.id === deadSend.message.id), 'user 消息未写时间线')
      pb = (await ctx.rpc('bots.get', { id: peer.id })).bot
      expect(pb.unread_count === 1, `user/system 计入未读? unread=${pb.unread_count}`)
      const del = ctx.cli(['bots', 'rm', peer.id])
      expect(del.deleted === true && del.id === peer.id, `bots rm=${JSON.stringify(del)}`)
      expect(!(await ctx.rpc('bots.list')).bots.some((b) => b.id === peer.id), '删除后 bots.list 仍有 peer')
      expect(!existsSync(join(ctx.dataDir, 'bots', peer.id)), '删除后记录目录（含附件）仍存在')
      expect(!existsSync(peer.workspace), '删除后 workspace 仍存在')
      let gone = false
      try { await ctx.hcGet(peer.terminal_ref) } catch (err) { if (err.kind === 'not_found') gone = true }
      expect(gone, `删除后 hc 终端 ${peer.terminal_ref} 仍存在`)
      await waitFor(() => ctx.eventStream.events.some((e) => e.type === 'bot.deleted' && e.botId === peer.id), 3000, 100, 'bot.deleted 事件')
      return `system notice=${deadSend.notice.id} 落时间线且 peer unread_count 保持 1；删除 id=${peer.id} 后记录/附件/workspace 删除、hc terminal get=not_found、bot.deleted 事件收到`
    })
  } catch (err) {
    failure = err
    console.error(`\n[e2e-r2] 失败: ${err.message}`)
    if (existsSync(ctx.daemonLog)) console.error(`[e2e-r2] daemon 日志尾部:\n${tail(readFileSync(ctx.daemonLog, 'utf8'), 1800)}`)
    const hcErr = ctx.hc?.stderr?.() ?? ''
    if (hcErr) console.error(`[e2e-r2] hc connect stderr 尾部:\n${tail(hcErr, 600)}`)
    const mcpErr = ctx.mcp?.stderr?.() ?? ''
    if (mcpErr) console.error(`[e2e-r2] odela mcp stderr 尾部:\n${tail(mcpErr, 600)}`)
  } finally {
    const cleanupIssues = await ctx.cleanup()
    if (!failure && cleanupIssues.length) failure = new Error(`清理未完成: ${cleanupIssues.join('; ')}`)
  }
  reporter.printSummary()
  console.log('说明: 真实模型自主调用 odela MCP/skill 依赖用户配置 skill/MCP，不在脚本内伪造；本脚本以真实 odela mcp/CLI 模拟 sender。')
  if (failure) { console.error(`\n[e2e-r2] 结果: FAIL (${failure.message})`); process.exitCode = 1 }
  else { console.log('\n[e2e-r2] 结果: PASS'); process.exitCode = 0 }
}

main()
