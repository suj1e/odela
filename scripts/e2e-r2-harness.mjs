// R3 真实端到端验收共享工具：临时隔离、真实 odelad/hc/pi 生命周期、CLI/RPC/事件/MCP 客户端与清理。
// 绝不触碰用户真实 ~/.odela、~/.odela-workspace 或无关 hc 终端；所有子进程 windowsHide:true。
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const isWin = process.platform === 'win32'
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
export const tail = (text, max = 800) => { const s = String(text ?? '').trim(); return s.length > max ? s.slice(-max) : s }
export const expect = (cond, msg) => { if (!cond) throw new Error(msg) }

export function createReporter(name) {
  const results = []
  const record = (id, title, status, detail = '') => {
    results.push({ id, title, status, detail })
    console.log(`[${status}] ${id} ${title}${detail ? ` — ${detail}` : ''}`)
  }
  const step = async (id, title, fn) => {
    try { const detail = await fn(); record(id, title, 'PASS', detail); return detail }
    catch (err) { record(id, title, 'FAIL', err.message); throw err }
  }
  const printSummary = () => {
    console.log(`\n===== ${name} 结果汇总 =====`)
    for (const r of results) console.log(`${r.status.padEnd(4)} ${r.id} ${r.title}${r.detail ? `\n     ${r.detail}` : ''}`)
  }
  return { results, record, step, printSummary }
}

export function openEvents(socketPath) {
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

// 官方 stdio NDJSON JSON-RPC（hc connect / odela mcp 共用）。
export function spawnLineRpc(cmd, args, env) {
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

export async function waitFor(fn, timeoutMs, intervalMs, label) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() >= deadline) throw new Error(`等待超时 (${timeoutMs}ms): ${label}`)
    await sleep(intervalMs)
  }
}

const HC_TAP_GO = `package main
import("bufio";"os";"os/exec";"path/filepath";"strconv";"syscall")
func main(){
 dir:=os.Getenv("ODELA_E2E_HC_LOG_DIR")
 var f *os.File
 if dir!=""{os.MkdirAll(dir,0755);f,_=os.OpenFile(filepath.Join(dir,"hc-"+strconv.Itoa(os.Getpid())+".log"),os.O_CREATE|os.O_APPEND|os.O_WRONLY,0644)}
 cmd:=exec.Command("hc",os.Args[1:]...);cmd.Env=os.Environ();cmd.SysProcAttr=&syscall.SysProcAttr{HideWindow:true}
 in,_:=cmd.StdinPipe();cmd.Stdout=os.Stdout;cmd.Stderr=os.Stderr
 if err:=cmd.Start();err!=nil{os.Exit(1)}
 if f!=nil{defer f.Close()}
 sc:=bufio.NewScanner(os.Stdin);sc.Buffer(make([]byte,65536),4*1024*1024)
 for sc.Scan(){line:=append(append([]byte{},sc.Bytes()...),'\\n');if f!=nil{f.Write(line)};in.Write(line)}
 in.Close()
 if err:=cmd.Wait();err!=nil{if ee,ok:=err.(*exec.ExitError);ok{os.Exit(ee.ExitCode())};os.Exit(1)}
}
`

export class E2EContext {
  constructor(name, { withHcTap = false } = {}) {
    this.name = name
    this.withHcTap = withHcTap
    this.tempRoot = mkdtempSync(join(tmpdir(), `odela-e2e-${name}-`))
    this.dataDir = join(this.tempRoot, 'data')
    this.workspaceRoot = join(this.tempRoot, 'workspace')
    this.binDir = join(this.tempRoot, 'bin')
    this.fixturesDir = join(this.tempRoot, 'fixtures')
    this.daemonLog = join(this.tempRoot, 'daemon.log')
    this.socketPath = isWin ? `\\\\.\\pipe\\odela-e2e-${name}-${process.pid}-${randomBytes(4).toString('hex')}` : join(this.tempRoot, 'odela.sock')
    this.odeladExe = join(this.binDir, `odelad${isWin ? '.exe' : ''}`)
    this.odelaExe = join(this.binDir, `odela${isWin ? '.exe' : ''}`)
    this.hcTapDir = null
    this.hcPath = 'hc'
    this.hc = null
    this.daemon = null
    this.mcp = null
    this.eventStream = null
    this.trackedTerminals = new Set()
    this.trackedBotIds = new Set(['odela'])
  }

  mkdirs() {
    for (const dir of [this.binDir, this.workspaceRoot, this.fixturesDir]) mkdirSync(dir, { recursive: true })
    return this
  }

  envFor(extra = {}) {
    const env = { ...process.env, ODELA_HOME: this.dataDir, ODELA_SOCKET: this.socketPath, ODELA_WORKSPACE_ROOT: this.workspaceRoot }
    delete env.ODELA_BOT_ID
    if (this.hcTapDir) env.ODELA_E2E_HC_LOG_DIR = this.hcTapDir
    for (const [key, value] of Object.entries(extra)) { if (value === undefined) delete env[key]; else env[key] = value }
    return env
  }

  runSync(cmd, args, opts = {}) {
    const res = spawnSync(cmd, args, {
      cwd: opts.cwd, env: opts.env ?? process.env, encoding: 'utf8', windowsHide: true,
      shell: opts.shell ?? false, timeout: opts.timeout ?? 30000, maxBuffer: 32 * 1024 * 1024,
    })
    return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '', error: res.error }
  }

  runOk(cmd, args, opts = {}) {
    const res = this.runSync(cmd, args, opts)
    if (res.error || res.status !== 0) throw new Error(`${cmd} ${args.join(' ')} 失败 (status=${res.status}): ${tail(res.error?.message ?? res.stderr ?? res.stdout)}`)
    return res
  }

  prepareHcTap() {
    if (!this.withHcTap) return
    this.hcTapDir = join(this.tempRoot, 'hc-tap')
    mkdirSync(this.hcTapDir, { recursive: true })
    const shim = join(this.binDir, `hc-tap${isWin ? '.exe' : ''}`)
    if (isWin) {
      const srcDir = join(this.tempRoot, 'hc-tap-src')
      mkdirSync(srcDir, { recursive: true })
      writeFileSync(join(srcDir, 'main.go'), HC_TAP_GO)
      writeFileSync(join(srcDir, 'go.mod'), 'module odela-hctap\n\ngo 1.22\n')
      this.runOk('go', ['build', '-o', shim, '.'], { cwd: srcDir, env: { ...process.env, GOWORK: 'off' }, timeout: 120000 })
    } else {
      writeFileSync(shim, '#!/bin/sh\ntee -a "$ODELA_E2E_HC_LOG_DIR/hc-$$.log" >/dev/null | hc "$@"\n')
      chmodSync(shim, 0o755)
    }
    this.hcPath = shim
  }

  readHcTapRequests() {
    if (!this.hcTapDir || !existsSync(this.hcTapDir)) return []
    const requests = []
    for (const file of readdirSync(this.hcTapDir)) {
      let text = ''
      try { text = readFileSync(join(this.hcTapDir, file), 'utf8') } catch { continue }
      for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) continue
        try { requests.push(JSON.parse(line)) } catch {}
      }
    }
    return requests
  }

  buildGo() {
    this.mkdirs()
    this.runOk('go', ['build', '-o', this.odeladExe, './cmd/odelad'], { cwd: join(repoRoot, 'apps', 'core'), timeout: 180000 })
    this.runOk('go', ['build', '-o', this.odelaExe, './cmd/odela'], { cwd: join(repoRoot, 'apps', 'cli'), timeout: 180000 })
    this.prepareHcTap()
    return this
  }

  cli(args, { timeout = 90000, extraEnv = {} } = {}) {
    const res = this.runSync(this.odelaExe, ['--socket', this.socketPath, '--data-dir', this.dataDir, ...args], {
      cwd: repoRoot, env: this.envFor(extraEnv), timeout,
    })
    if (res.error || res.status !== 0) throw new Error(`odela ${args.join(' ')} 失败 (status=${res.status}): ${tail(res.stderr || res.error?.message || res.stdout)}`)
    try { return JSON.parse(res.stdout) } catch { throw new Error(`odela ${args.join(' ')} 输出非 JSON: ${tail(res.stdout)}`) }
  }

  rpc(method, params = {}, timeoutMs = 30000) {
    return new Promise((resolveCall, reject) => {
      const sock = net.createConnection(this.socketPath)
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

  async expectRpcError(method, params, code, kind) {
    try {
      await this.rpc(method, params)
    } catch (err) {
      if (err.code === code && (!kind || err.kind === kind)) return err
      throw new Error(`${method} 期望错误 ${code}/${kind}，实际=${err.message} code=${err.code} kind=${err.kind}`)
    }
    throw new Error(`${method} 期望错误 ${code}/${kind}，实际成功`)
  }

  async startEvents() {
    this.closeEvents()
    this.eventStream = openEvents(this.socketPath)
    await this.eventStream.ready
    return this.eventStream.events
  }

  closeEvents() {
    try { this.eventStream?.close() } catch {}
    this.eventStream = null
  }

  startHc() {
    this.hc = spawnLineRpc('hc', ['connect'], process.env)
    return this.hc
  }

  hcGet(ref) {
    return this.hc.request('terminal.get', { terminal: ref }, 10000)
  }

  waitHcPi(ref, timeoutMs, requireIdle = false) {
    return waitFor(async () => {
      let term
      try { term = await this.hcGet(ref) } catch (err) { if (err.kind === 'not_found') throw err; return null }
      if (term.state !== 'live' || term.status?.app !== 'pi') return null
      if (requireIdle && term.status?.state !== 'idle') return null
      return term
    }, timeoutMs, 200, `hc 终端 ${ref} live/pi${requireIdle ? '/idle' : ''}`)
  }

  async killTerminal(ref) {
    let term
    try { term = await this.hcGet(ref) } catch (err) { if (err.kind === 'not_found') return 'already-absent'; throw err }
    if (term.state !== 'finished') {
      try { await this.hc.request('terminal.kill', { terminal: ref }, 10000) } catch (err) { if (err.kind !== 'not_found') throw err }
    }
    const deadline = Date.now() + 8000
    while (Date.now() < deadline) {
      try { if ((await this.hcGet(ref)).state === 'finished') break }
      catch (err) { if (err.kind === 'not_found') return 'removed-by-exit'; return null }
      await sleep(100)
    }
    try { await this.hc.request('terminal.rm', { terminal: ref }, 10000) } catch (err) { if (err.kind !== 'not_found') throw err }
    try { await this.hcGet(ref); return 'still-present' } catch (err) { return err.kind === 'not_found' ? 'removed' : null }
  }

  startDaemon() {
    const fd = openSync(this.daemonLog, 'a')
    const child = spawn(
      this.odeladExe,
      ['serve', '--socket', this.socketPath, '--data-dir', this.dataDir, '--workspace-root', this.workspaceRoot, '--hc', this.hcPath],
      { cwd: repoRoot, env: this.envFor(), stdio: ['ignore', fd, fd], windowsHide: true },
    )
    closeSync(fd)
    const proc = { child, exited: false, code: null }
    child.on('exit', (code) => { proc.exited = true; proc.code = code })
    this.daemon = proc
    return proc
  }

  async stopDaemon() {
    const proc = this.daemon
    this.daemon = null
    if (!proc || proc.exited) return
    if (isWin) this.runSync('taskkill', ['/pid', String(proc.child.pid), '/T', '/F'], { stdio: 'ignore' })
    else proc.child.kill('SIGTERM')
    const deadline = Date.now() + 5000
    while (!proc.exited && Date.now() < deadline) await sleep(100)
    if (!proc.exited) { try { proc.child.kill('SIGKILL') } catch {}; await sleep(300) }
  }

  async waitDaemonReady(timeoutMs = 120000) {
    const deadline = Date.now() + timeoutMs
    let lastErr = ''
    while (Date.now() < deadline) {
      if (this.daemon?.exited) {
        const log = existsSync(this.daemonLog) ? readFileSync(this.daemonLog, 'utf8') : ''
        throw new Error(`odelad 提前退出 code=${this.daemon.code}: ${tail(log)}`)
      }
      try { await this.rpc('bots.list', {}, Math.min(5000, Math.max(500, deadline - Date.now()))); return }
      catch (err) { lastErr = err.message }
      await sleep(200)
    }
    throw new Error(`odelad 未在 ${timeoutMs}ms 内就绪: ${lastErr}`)
  }

  async initMcp(defaultBotId = 'odela') {
    this.mcp = spawnLineRpc(this.odelaExe, ['--socket', this.socketPath, '--data-dir', this.dataDir, 'mcp'], this.envFor({ ODELA_BOT_ID: defaultBotId }))
    const init = await this.mcp.request('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: `odela-e2e-${this.name}`, version: '0.1.0' } }, 30000)
    expect(init.serverInfo?.name === 'odela', `MCP serverInfo=${JSON.stringify(init.serverInfo)}`)
    this.mcp.notify('notifications/initialized', {})
    await sleep(100)
    const tools = (await this.mcp.request('tools/list', {}, 10000)).tools ?? []
    const callTool = async (name, args) => {
      const res = await this.mcp.request('tools/call', { name, arguments: args }, 60000)
      const text = res.content?.[0]?.text ?? ''
      if (res.isError) throw new Error(`MCP ${name} 错误: ${tail(text)}`)
      return text ? JSON.parse(text) : {}
    }
    return { init, tools, callTool }
  }

  async cleanup() {
    const issues = []
    try { await this.mcp?.close() } catch {}
    this.mcp = null
    this.closeEvents()
    try { await this.stopDaemon() } catch (err) { issues.push(`stop daemon: ${err.message}`) }
    const botsDir = join(this.dataDir, 'bots')
    if (existsSync(botsDir)) {
      for (const id of readdirSync(botsDir)) {
        this.trackedBotIds.add(id)
        try {
          const meta = JSON.parse(readFileSync(join(botsDir, id, 'meta.json'), 'utf8'))
          if (meta.terminal_ref) this.trackedTerminals.add(meta.terminal_ref)
        } catch {}
      }
    }
    if (this.hc) {
      for (const ref of this.trackedTerminals) {
        try {
          const status = await this.killTerminal(ref)
          if (!['removed', 'removed-by-exit', 'already-absent'].includes(status)) issues.push(`hc 终端 ${ref} 清理结果=${status ?? 'unknown'}`)
        } catch (err) { issues.push(`hc 终端 ${ref}: ${err.message}`) }
      }
      await this.hc.close()
      this.hc = null
    }
    try { rmSync(this.tempRoot, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }) }
    catch (err) { issues.push(`删除临时目录失败: ${err.message}`) }
    if (issues.length) console.error(`[CLEANUP] 未完全清理: ${issues.join(' | ')}`)
    else console.log(`[CLEANUP] 已清理 daemon、核验 ${this.trackedTerminals.size} 个 hc 终端引用均无残留与临时目录 ${this.tempRoot}`)
    return issues
  }
}

export function writeFixture(dir, name, content) {
  const file = join(dir, basename(name))
  writeFileSync(file, content)
  return file
}

export function fileSize(path) { return statSync(path).size }
