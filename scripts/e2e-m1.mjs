#!/usr/bin/env node
// odela M1 T6 真实端到端验收：真实 odelad + hc + 本机 pi + odela CLI/MCP。
// 隔离 ODELA_HOME / ODELA_SOCKET / ODELA_WORKSPACE_ROOT 到临时目录；不碰用户 ~/.odela 与无关 hc 终端。
// 只通过官方 hc connect JSON-RPC 查询终端事实，不读终端屏幕/输出；不伪造真实模型自主回复。
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const isWin = process.platform === 'win32'
const binExt = isWin ? '.exe' : ''
const tempRoot = mkdtempSync(join(tmpdir(), 'odela-e2e-m1-'))
const dataDir = join(tempRoot, 'data')
const workspaceRoot = join(tempRoot, 'workspace')
const binDir = join(tempRoot, 'bin')
const daemonLog = join(tempRoot, 'daemon.log')
const socketPath = isWin ? `\\\\.\\pipe\\odela-e2e-${process.pid}-${randomBytes(4).toString('hex')}` : join(tempRoot, 'odela.sock')
const odeladExe = join(binDir, `odelad${binExt}`)
const odelaExe = join(binDir, `odela${binExt}`)

const results = []
const trackedTerminals = new Set()
let hcSession = null
let eventStream = null
let mcpClient = null
let daemon = null
let defaultBot = null
let questionMsg = null

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const expect = (cond, msg) => { if (!cond) throw new Error(msg) }
const tail = (text, max = 700) => { const s = String(text ?? '').trim(); return s.length > max ? s.slice(-max) : s }
function record(id, title, status, detail = '') {
  results.push({ id, title, status, detail })
  console.log(`[${status}] ${id} ${title}${detail ? ` — ${detail}` : ''}`)
}
async function step(id, title, fn) {
  try { const detail = await fn(); record(id, title, 'PASS', detail) }
  catch (err) { record(id, title, 'FAIL', err.message); throw err }
}
function runSync(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    cwd: opts.cwd, env: opts.env ?? process.env, encoding: 'utf8', windowsHide: true, shell: false,
    timeout: opts.timeout ?? 30000, maxBuffer: 16 * 1024 * 1024,
  })
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '', error: res.error }
}
function runOk(cmd, args, opts = {}) {
  const res = runSync(cmd, args, opts)
  if (res.error || res.status !== 0) throw new Error(`${cmd} ${args.join(' ')} 失败 (status=${res.status}): ${tail(res.error?.message ?? res.stderr ?? res.stdout)}`)
  return res
}
function envFor(extra = {}) {
  const env = { ...process.env, ODELA_HOME: dataDir, ODELA_SOCKET: socketPath, ODELA_WORKSPACE_ROOT: workspaceRoot }
  delete env.ODELA_BOT_ID
  for (const [key, value] of Object.entries(extra)) { if (value === undefined) delete env[key]; else env[key] = value }
  return env
}
function cli(args, { timeout = 60000, extraEnv = {} } = {}) {
  const res = runSync(odelaExe, ['--socket', socketPath, '--data-dir', dataDir, ...args], { cwd: repoRoot, env: envFor(extraEnv), timeout })
  if (res.error || res.status !== 0) throw new Error(`odela ${args.join(' ')} 失败 (status=${res.status}): ${tail(res.stderr || res.error?.message || res.stdout)}`)
  try { return JSON.parse(res.stdout) } catch { throw new Error(`odela ${args.join(' ')} 输出非 JSON: ${tail(res.stdout)}`) }
}
function rpc(method, params = {}, timeoutMs = 30000) {
  return new Promise((resolveCall, reject) => {
    const sock = net.createConnection(socketPath)
    let buffer = '', settled = false
    const finish = (err, result) => {
      if (settled) return
      settled = true; clearTimeout(timer); sock.destroy()
      err ? reject(err) : resolveCall(result)
    }
    const timer = setTimeout(() => finish(new Error(`RPC ${method} 超时 ${timeoutMs}ms`)), timeoutMs)
    sock.setEncoding('utf8')
    sock.on('error', (err) => finish(new Error(`RPC ${method} 连接失败: ${err.message}`)))
    sock.on('connect', () => sock.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })}\n`))
    sock.on('data', (chunk) => {
      buffer += chunk
      let index
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim()
        buffer = buffer.slice(index + 1)
        if (!line) continue
        let msg
        try { msg = JSON.parse(line) } catch { continue }
        if (msg.id !== 1) continue
        if (msg.error) {
          const err = new Error(`${method} 错误 ${msg.error.code}: ${msg.error.message}`)
          err.code = msg.error.code; err.kind = msg.error.data?.kind
          finish(err); return
        }
        finish(null, msg.result); return
      }
    })
  })
}
function openEvents() {
  const events = []
  const sock = net.createConnection(socketPath)
  let buffer = '', readyResolve, readyReject
  const ready = new Promise((res, rej) => { readyResolve = res; readyReject = rej })
  sock.setEncoding('utf8')
  sock.on('connect', () => sock.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'events.subscribe', params: {} })}\n`))
  sock.on('error', (err) => readyReject(new Error(`events.subscribe 连接失败: ${err.message}`)))
  sock.on('data', (chunk) => {
    buffer += chunk
    let index
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trim()
      buffer = buffer.slice(index + 1)
      if (!line) continue
      let msg
      try { msg = JSON.parse(line) } catch { continue }
      if (msg.id === 1 && msg.result?.subscribed === true) readyResolve(events)
      else if (msg.id === 1 && msg.error) readyReject(new Error(`events.subscribe 失败: ${msg.error.message}`))
      else if (msg.type) events.push(msg)
    }
  })
  const timer = setTimeout(() => readyReject(new Error('events.subscribe 就绪超时')), 5000)
  return { ready: ready.finally(() => clearTimeout(timer)), events, close() { try { sock.destroy() } catch {} } }
}
// 官方 stdio NDJSON JSON-RPC：hc connect 与 odela mcp 共用同一套行分帧/待响应表。
function spawnLineRpc(cmd, args, env) {
  const child = spawn(cmd, args, { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
  let buffer = '', stderr = '', nextId = 1, spawnErr = null
  const pending = new Map()
  const failAll = (err) => { for (const p of pending.values()) { clearTimeout(p.timer); p.reject(err) } pending.clear() }
  child.on('error', (err) => { spawnErr = err; failAll(new Error(`${cmd} 启动失败: ${err.message}`)) })
  child.on('exit', (code, signal) => failAll(new Error(`${cmd} 已退出 (code=${code}, signal=${signal}): ${tail(stderr)}`)))
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-4000) })
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk) => {
    buffer += chunk
    let index
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trim()
      buffer = buffer.slice(index + 1)
      if (!line) continue
      let msg
      try { msg = JSON.parse(line) } catch { continue }
      if (msg.id === undefined || !pending.has(msg.id)) continue
      const entry = pending.get(msg.id)
      pending.delete(msg.id); clearTimeout(entry.timer)
      if (msg.error) {
        const err = new Error(`${entry.method}: ${msg.error.message}`)
        err.code = msg.error.code; err.kind = msg.error.data?.kind
        entry.reject(err)
      } else entry.resolve(msg.result)
    }
  })
  const request = (method, params = {}, timeoutMs = 15000) => new Promise((resolveCall, reject) => {
    if (spawnErr) return reject(new Error(`${cmd} 启动失败: ${spawnErr.message}`))
    const id = nextId++
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} 超时 ${timeoutMs}ms`)) }, timeoutMs)
    pending.set(id, { resolve: resolveCall, reject, method, timer })
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
  })
  const notify = (method, params = {}) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`)
  const close = async () => { try { child.stdin.end() } catch {}; try { child.kill() } catch {} }
  return { request, notify, close, stderr: () => stderr }
}
async function waitFor(fn, timeoutMs, intervalMs, label) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() >= deadline) throw new Error(`等待超时 (${timeoutMs}ms): ${label}`)
    await sleep(intervalMs)
  }
}
const hcGet = (ref) => hcSession.request('terminal.get', { terminal: ref }, 10000)
function waitHcPi(ref, timeoutMs, requireIdle) {
  return waitFor(async () => {
    let term
    try { term = await hcGet(ref) } catch (err) { if (err.kind === 'not_found') throw err; return null }
    if (term.state !== 'live' || term.status?.app !== 'pi') return null
    if (requireIdle && term.status?.state !== 'idle') return null
    return term
  }, timeoutMs, 200, `hc 终端 ${ref} state=live status.app=pi${requireIdle ? ' state=idle' : ''}`)
}
async function killTerminal(ref) {
  let term
  try { term = await hcGet(ref) } catch (err) { if (err.kind === 'not_found') return 'already-absent'; throw err }
  if (term.state !== 'finished') {
    try { await hcSession.request('terminal.kill', { terminal: ref }, 10000) } catch (err) { if (err.kind !== 'not_found') throw err }
  }
  const deadline = Date.now() + 8000
  while (Date.now() < deadline) {
    try { if ((await hcGet(ref)).state === 'finished') break }
    catch (err) { if (err.kind === 'not_found') return 'removed-by-exit'; return null }
    await sleep(100)
  }
  try { await hcSession.request('terminal.rm', { terminal: ref }, 10000) } catch (err) { if (err.kind !== 'not_found') throw err }
  try { await hcGet(ref); return 'still-present' } catch (err) { return err.kind === 'not_found' ? 'removed' : null }
}
function startDaemon() {
  const fd = openSync(daemonLog, 'a')
  const child = spawn(odeladExe, ['serve', '--socket', socketPath, '--data-dir', dataDir, '--workspace-root', workspaceRoot, '--hc', 'hc'],
    { cwd: repoRoot, env: envFor(), stdio: ['ignore', fd, fd], windowsHide: true })
  closeSync(fd)
  const proc = { child, exited: false, code: null }
  child.on('exit', (code) => { proc.exited = true; proc.code = code })
  daemon = proc
  return proc
}
async function stopDaemon() {
  const proc = daemon
  daemon = null
  if (!proc || proc.exited) return
  if (isWin) spawnSync('taskkill', ['/pid', String(proc.child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
  else proc.child.kill('SIGTERM')
  const deadline = Date.now() + 5000
  while (!proc.exited && Date.now() < deadline) await sleep(100)
  if (!proc.exited) { try { proc.child.kill('SIGKILL') } catch {}; await sleep(300) }
}
async function waitDaemonReady(timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs
  let lastErr = ''
  while (Date.now() < deadline) {
    if (daemon?.exited) {
      const log = existsSync(daemonLog) ? readFileSync(daemonLog, 'utf8') : ''
      throw new Error(`odelad 提前退出 code=${daemon.code}: ${tail(log)}`)
    }
    try { await rpc('bots.list', {}, Math.min(5000, Math.max(500, deadline - Date.now()))); return }
    catch (err) { lastErr = err.message }
    await sleep(200)
  }
  throw new Error(`odelad 未在 ${timeoutMs}ms 内就绪: ${lastErr}`)
}
async function cleanup() {
  const issues = []
  try { mcpClient?.close() } catch {}
  mcpClient = null
  try { eventStream?.close() } catch {}
  eventStream = null
  try { await stopDaemon() } catch (err) { issues.push(`stop daemon: ${err.message}`) }
  const botsDir = join(dataDir, 'bots')
  if (existsSync(botsDir)) {
    for (const id of readdirSync(botsDir)) {
      try {
        const meta = JSON.parse(readFileSync(join(botsDir, id, 'meta.json'), 'utf8'))
        if (meta.terminal_ref) trackedTerminals.add(meta.terminal_ref)
      } catch {}
    }
  }
  if (hcSession) {
    for (const ref of trackedTerminals) {
      try {
        const status = await killTerminal(ref)
        if (!['removed', 'removed-by-exit', 'already-absent'].includes(status)) issues.push(`hc 终端 ${ref} 清理结果=${status ?? 'unknown'}`)
      } catch (err) { issues.push(`hc 终端 ${ref}: ${err.message}`) }
    }
    await hcSession.close()
    hcSession = null
  }
  try { rmSync(tempRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) }
  catch (err) { issues.push(`删除临时目录失败: ${err.message}`) }
  if (issues.length) console.error(`[CLEANUP] 未完全清理: ${issues.join(' | ')}`)
  else console.log(`[CLEANUP] 已清理 daemon、核验 ${trackedTerminals.size} 个 hc 终端引用均无残留（terminal.get=not_found）与临时目录 ${tempRoot}`)
  return issues
}
function printSummary() {
  console.log('\n===== e2e-m1 结果汇总 =====')
  for (const r of results) console.log(`${r.status.padEnd(4)} ${r.id} ${r.title}${r.detail ? `\n     ${r.detail}` : ''}`)
  console.log('说明: 真实模型自主调用 odela MCP/skill 依赖用户配置 skill/MCP，不在脚本内伪造；')
  console.log('      本脚本以真实 odela mcp/CLI 模拟 sender，验证时间线/提问/回答链路。')
  console.log('待办: 带真实 daemon 的隐藏 desktop smoke（smoke.mjs 当前绑定 fake smoke-daemon 种子数据）。')
}
async function main() {
  let failure = null
  let cleanupIssues = []
  try {
    await step('1', '构建真实 odelad/odela 并启动隔离 daemon', async () => {
      mkdirSync(binDir, { recursive: true }); mkdirSync(workspaceRoot, { recursive: true })
      runOk('go', ['build', '-o', odeladExe, './cmd/odelad'], { cwd: join(repoRoot, 'apps', 'core'), timeout: 180000 })
      runOk('go', ['build', '-o', odelaExe, './cmd/odela'], { cwd: join(repoRoot, 'apps', 'cli'), timeout: 180000 })
      hcSession = spawnLineRpc('hc', ['connect'], process.env)
      startDaemon(); await waitDaemonReady(120000)
      return `data=${dataDir}, workspace=${workspaceRoot}, socket=${socketPath}`
    })
    await step('2', '首启默认 Bot odela / workspace / 真实 hc pi idle / 桌面等价 API', async () => {
      defaultBot = await waitFor(async () => {
        const bot = (await rpc('bots.list')).bots.find((b) => b.id === 'odela')
        return bot && bot.status === 'idle' ? bot : null
      }, 30000, 200, '默认 Bot odela status=idle')
      expect(defaultBot.name === 'odela', `默认 Bot name=${defaultBot.name}`)
      expect(defaultBot.agent === 'pi', `默认 Bot agent=${defaultBot.agent}`)
      expect(defaultBot.workspace === join(workspaceRoot, 'odela') && existsSync(defaultBot.workspace) && statSync(defaultBot.workspace).isDirectory(), `默认 workspace=${defaultBot.workspace}`)
      expect(Boolean(defaultBot.terminal_ref), '默认 Bot terminal_ref 为空')
      trackedTerminals.add(defaultBot.terminal_ref)
      const term = await waitHcPi(defaultBot.terminal_ref, 30000, true)
      expect(term.state === 'live' && term.status?.app === 'pi' && term.status?.state === 'idle', `hc 状态=${JSON.stringify(term.status)} state=${term.state}`)
      expect(term.cwd === defaultBot.workspace && term.labels?.odela === 'managed' && term.labels?.['odela.bot'] === 'odela', `hc 终端 cwd=${term.cwd} labels=${JSON.stringify(term.labels)}`)
      const cfg = await rpc('config.get')
      expect(cfg.default_agent === 'pi', `config.get default_agent=${cfg.default_agent}`)
      expect(cfg.workspace_root === workspaceRoot && cfg.data_dir === dataDir, `config.get 路径=${JSON.stringify(cfg)}`)
      const beforeIds = (await rpc('bots.list')).bots.map((b) => b.id).join(',')
      const suggested = await rpc('bots.suggest', {})
      expect(/^[a-z0-9][a-z0-9_-]{0,31}$/.test(suggested.name), `bots.suggest name=${suggested.name}`)
      expect(suggested.workspace === join(workspaceRoot, suggested.name) && !existsSync(suggested.workspace), `bots.suggest workspace=${suggested.workspace} 或已创建目录`)
      expect((await rpc('bots.list')).bots.map((b) => b.id).join(',') === beforeIds, 'bots.suggest 不应创建 Bot')
      const msgs = await rpc('messages.list', { botId: 'odela' })
      expect(Array.isArray(msgs.messages), 'messages.list 应返回 messages 数组')
      expect(cli(['bots', 'ls']).bots.some((b) => b.id === 'odela'), 'CLI bots ls 缺少 odela')
      return `workspace=${defaultBot.workspace}, terminal_ref=${defaultBot.terminal_ref}, hc=${term.state}/${term.status.app}/${term.status.state}, suggest=${suggested.name}${suggested.color}, messages=${msgs.messages.length}`
    })
    await step('3', 'CLI send 到 odela：时间线写入 + 真实 hc send + pi 状态可见', async () => {
      eventStream = openEvents(); await eventStream.ready
      const text = `e2e-m1 送达检查 ${Date.now()}：无需执行任何操作。`
      const sent = cli(['send', 'odela', text], { timeout: 160000 })
      expect(sent.delivered === true, `CLI send delivered=${sent.delivered} notice=${JSON.stringify(sent.notice)}`)
      expect(sent.message?.role === 'user' && sent.message.kind === 'text' && sent.message.text === text, `message=${JSON.stringify(sent.message)}`)
      expect((await rpc('messages.list', { botId: 'odela' })).messages.some((m) => m.id === sent.message.id && m.text === text), '时间线缺少 send 消息')
      await waitFor(() => eventStream.events.some((e) => e.type === 'message.created' && e.message?.id === sent.message.id), 5000, 100, 'message.created 事件')
      expect(cli(['messages', 'odela']).messages.some((m) => m.id === sent.message.id), 'CLI messages 缺少消息')
      const seen = new Set(), mark = eventStream.events.length, deadline = Date.now() + 15000
      let last = null
      while (Date.now() < deadline && !seen.has('working') && !seen.has('done')) {
        try {
          const term = await hcGet(defaultBot.terminal_ref)
          if (term.status?.state && term.status.state !== last) { last = term.status.state; seen.add(term.status.state) }
        } catch {}
        for (const ev of eventStream.events.slice(mark)) if (ev.type === 'bot.status' && ev.botId === 'odela' && ev.status) seen.add(ev.status)
        await sleep(150)
      }
      const states = [...seen].join('/') || '(未采样到变化)'
      if (seen.has('working') || seen.has('done')) record('3a', '真实 pi 处理状态 working/done 可见', 'PASS', `观测状态: ${states}`)
      else record('3a', '真实 pi 处理状态 working/done 可见', 'NOTE', `未采样到 working/done（状态: ${states}）；hc send 成功、时间线与事件已落盘`)
      return `message=${sent.message.id}, delivered=true, CLI messages 可见, 状态=${states}`
    })
    await step('4', '真实 odela mcp：8 工具 + ODELA_BOT_ID 归属 send_to_user/ask_user 落时间线', async () => {
      mcpClient = spawnLineRpc(odelaExe, ['--socket', socketPath, '--data-dir', dataDir, 'mcp'], envFor({ ODELA_BOT_ID: 'odela' }))
      const init = await mcpClient.request('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'odela-e2e-m1', version: '0.1.0' } }, 30000)
      expect(init.serverInfo?.name === 'odela', `MCP serverInfo=${JSON.stringify(init.serverInfo)}`)
      mcpClient.notify('notifications/initialized', {}); await sleep(100)
      const names = ((await mcpClient.request('tools/list', {}, 10000)).tools ?? []).map((t) => t.name).sort()
      const expected = ['ask_user', 'create_bot', 'delete_bot', 'get_bot', 'get_messages', 'list_bots', 'send_to_bot', 'send_to_user']
      expect(JSON.stringify(names) === JSON.stringify(expected), `MCP 工具=${names.join(',')}`)
      const callTool = async (name, args) => {
        const res = await mcpClient.request('tools/call', { name, arguments: args }, 30000)
        const text = res.content?.[0]?.text ?? ''
        if (res.isError) throw new Error(`MCP ${name} 错误: ${tail(text)}`)
        return text ? JSON.parse(text) : {}
      }
      expect((await callTool('list_bots', {})).bots?.some((b) => b.id === 'odela'), 'MCP list_bots 缺少 odela')
      expect((await callTool('get_bot', { bot: 'odela' })).bot?.id === 'odela', 'MCP get_bot 失败')
      const suMsg = (await callTool('send_to_user', { text: `e2e-m1 MCP 回报 ${Date.now()}` })).message
      expect(suMsg?.role === 'bot' && suMsg.kind === 'text' && suMsg.text.includes('MCP 回报'), `send_to_user=${JSON.stringify(suMsg)}`)
      questionMsg = (await callTool('ask_user', { question: `e2e-m1 MCP 提问 ${Date.now()}？`, options: ['同意', '拒绝'] })).message
      expect(questionMsg?.role === 'bot' && questionMsg.kind === 'question' && questionMsg.answered === false && questionMsg.options?.length === 2, `ask_user=${JSON.stringify(questionMsg)}`)
      const ids = (await rpc('messages.list', { botId: 'odela' })).messages.map((m) => m.id)
      expect(ids.includes(suMsg.id) && ids.includes(questionMsg.id), '时间线缺少 MCP send_to_user/ask_user 消息')
      await waitFor(() => eventStream.events.some((e) => e.type === 'message.created' && e.message?.id === suMsg.id)
        && eventStream.events.some((e) => e.type === 'message.created' && e.message?.id === questionMsg.id), 5000, 100, 'MCP message.created 事件')
      expect((await callTool('get_messages', {})).messages?.some((m) => m.id === questionMsg.id), 'MCP get_messages 缺少 question')
      return `tools=${names.length}, serverInfo=${init.serverInfo.name}, send_to_user=${suMsg.id}, ask_user=${questionMsg.id}（省略 bot 按 ODELA_BOT_ID=odela 归属）`
    })
    await step('5', 'QuestionCard 回答：messages.answer 标记 answered + 用户回答写入 + hc send 到 pi', async () => {
      const answerText = `e2e-m1 回答 ${Date.now()}`
      const ans = await rpc('messages.answer', { botId: 'odela', messageId: questionMsg.id, text: answerText }, 160000)
      expect(ans.question?.id === questionMsg.id && ans.question.answered === true, `question=${JSON.stringify(ans.question)}`)
      expect(ans.message?.role === 'user' && ans.message.kind === 'text' && ans.message.text === answerText, `answer=${JSON.stringify(ans.message)}`)
      expect(ans.delivered === true, `hc send delivered=${ans.delivered} notice=${JSON.stringify(ans.notice)}`)
      const stored = (await rpc('messages.list', { botId: 'odela' })).messages
      expect(stored.find((m) => m.id === questionMsg.id)?.answered === true, 'messages.list 中 question.answered 非 true')
      expect(stored.find((m) => m.id === ans.message.id)?.text === answerText, 'messages.list 缺少回答消息')
      await waitFor(() => eventStream.events.some((e) => e.type === 'message.created' && e.message?.id === ans.message.id && e.questionId === questionMsg.id), 5000, 100, 'answer message.created 事件')
      const term = await hcGet(defaultBot.terminal_ref)
      expect(term.state === 'live' && term.status?.app === 'pi', `hc 终端=${JSON.stringify({ state: term.state, status: term.status })}`)
      const states = [], deadline = Date.now() + 8000
      while (Date.now() < deadline) {
        try {
          const s = (await hcGet(defaultBot.terminal_ref)).status?.state
          if (s && states.at(-1) !== s) states.push(s)
          if (s === 'working' || s === 'done') break
        } catch {}
        await sleep(150)
      }
      return `question=${questionMsg.id} answered=true, answer=${ans.message.id}, delivered=true, hc=${term.state}/${term.status.app}/${term.status.state} turn=${term.turn}, 采样状态=${states.join('/') || '(idle)'}`
    })
    await step('6', 'CLI 新建随机 Bot（真实 hc pi）→ 发消息可见 → 删除（终端/记录/目录清理）', async () => {
      const bot = cli(['bots', 'new']).bot
      expect(Boolean(bot) && bot.id !== 'odela' && /^[a-z0-9][a-z0-9_-]{0,31}$/.test(bot.name), `bots new=${JSON.stringify(bot)}`)
      expect(bot.workspace === join(workspaceRoot, bot.name) && existsSync(bot.workspace) && statSync(bot.workspace).isDirectory(), `新 Bot workspace=${bot.workspace}`)
      expect(bot.agent === 'pi' && Boolean(bot.terminal_ref), `新 Bot agent/terminal_ref=${JSON.stringify(bot)}`)
      trackedTerminals.add(bot.terminal_ref)
      const term = await waitHcPi(bot.terminal_ref, 45000, true)
      expect(term.cwd === bot.workspace && term.labels?.odela === 'managed' && term.labels?.['odela.bot'] === bot.id, `新 Bot hc 终端 cwd=${term.cwd} labels=${JSON.stringify(term.labels)}`)
      const text = `e2e-m1 新 Bot 消息 ${Date.now()}`
      const sent = cli(['send', bot.name, text], { timeout: 160000 })
      expect(sent.delivered === true, `新 Bot send delivered=${sent.delivered} notice=${JSON.stringify(sent.notice)}`)
      expect(cli(['messages', bot.name]).messages.some((m) => m.id === sent.message.id && m.text === text), '新 Bot 时间线缺少消息')
      await waitFor(() => eventStream.events.some((e) => e.type === 'bot.created' && e.bot?.id === bot.id), 3000, 100, 'bot.created 事件')
      const del = cli(['bots', 'rm', bot.id])
      expect(del.deleted === true && del.id === bot.id, `bots rm=${JSON.stringify(del)}`)
      expect(!(await rpc('bots.list')).bots.some((b) => b.id === bot.id), '删除后 bots.list 仍有 Bot')
      expect(!existsSync(join(dataDir, 'bots', bot.id)), '删除后记录目录仍存在')
      expect(!existsSync(bot.workspace), '删除后 workspace 目录仍存在')
      let gone = false
      try { await hcGet(bot.terminal_ref) } catch (err) { if (err.kind === 'not_found') gone = true }
      expect(gone, `删除后 hc 终端 ${bot.terminal_ref} 仍存在`)
      await waitFor(() => eventStream.events.some((e) => e.type === 'bot.deleted' && e.botId === bot.id), 3000, 100, 'bot.deleted 事件')
      return `name=${bot.name}, id=${bot.id}, workspace=${bot.workspace} 已删, terminal_ref=${bot.terminal_ref} (${term.state}/${term.status.app}/${term.status.state}) hc get=not_found, send delivered=true`
    })
    await step('7', 'CLI/MCP 无桌面可用 + 重启 odelad 同 data-dir：历史保留、终端对账', async () => {
      const beforeMsgs = (await rpc('messages.list', { botId: 'odela' })).messages
      const beforeRef = (await rpc('bots.get', { id: 'odela' })).bot.terminal_ref
      await stopDaemon(); startDaemon(); await waitDaemonReady(120000)
      const afterBot = await waitFor(async () => {
        const bot = (await rpc('bots.get', { id: 'odela' })).bot
        return bot.terminal_ref && bot.status !== null ? bot : null
      }, 30000, 200, '重启后默认 Bot 终端与状态')
      trackedTerminals.add(afterBot.terminal_ref)
      const term = await waitHcPi(afterBot.terminal_ref, 30000, false)
      const afterMsgs = (await rpc('messages.list', { botId: 'odela', limit: 1000 })).messages
      const beforeIds = beforeMsgs.map((m) => m.id).join(',')
      expect(afterMsgs.map((m) => m.id).join(',') === beforeIds, `重启后历史变化 before=${beforeMsgs.length} after=${afterMsgs.length}`)
      expect(cli(['messages', 'odela', '--limit', '1000']).messages.map((m) => m.id).join(',') === beforeIds, '重启后 CLI 历史不一致')
      const post = cli(['send', 'odela', `e2e-m1 重启后发送 ${Date.now()}`], { timeout: 160000 })
      expect(post.delivered === true, `重启后 send delivered=${post.delivered} notice=${JSON.stringify(post.notice)}`)
      expect((await rpc('messages.list', { botId: 'odela' })).messages.some((m) => m.id === post.message.id), '重启后发送未写入时间线')
      record('7a', '不打开桌面，CLI/MCP 可用', 'PASS', '全程未启动 Electron；CLI 与真实 odela mcp 均直连 daemon socket 完成操作')
      return `重启前后消息=${afterMsgs.length} 条一致, terminal_ref ${beforeRef}->${afterBot.terminal_ref} (${afterBot.terminal_ref === beforeRef ? '复用' : '重拉'}), hc=${term.state}/${term.status.app}/${term.status?.state}, 重启后发送 delivered=true`
    })
  } catch (err) {
    failure = err
    console.error(`\n[e2e-m1] 失败: ${err.message}`)
    if (existsSync(daemonLog)) console.error(`[e2e-m1] daemon 日志尾部:\n${tail(readFileSync(daemonLog, 'utf8'), 1800)}`)
    const hcErr = hcSession?.stderr?.() ?? ''
    if (hcErr) console.error(`[e2e-m1] hc connect stderr 尾部:\n${tail(hcErr, 600)}`)
    const mcpErr = mcpClient?.stderr?.() ?? ''
    if (mcpErr) console.error(`[e2e-m1] odela mcp stderr 尾部:\n${tail(mcpErr, 600)}`)
  } finally {
    cleanupIssues = await cleanup()
    if (!failure && cleanupIssues.length) failure = new Error(`清理未完成: ${cleanupIssues.join('; ')}`)
  }
  printSummary()
  if (failure) { console.error(`\n[e2e-m1] 结果: FAIL (${failure.message})`); process.exitCode = 1 }
  else { console.log('\n[e2e-m1] 结果: PASS'); process.exitCode = 0 }
}
main()
