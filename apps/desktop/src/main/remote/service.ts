import { app } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { access, readFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { networkInterfaces } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import type { RemoteAccessInfo } from '../../shared/remote'
import { resolveCorePaths } from '../core/paths'

const PROTOCOL_VERSION = '1.0.0' as const
const DEFAULT_RELAY_PORT = 8787
const PORT_ATTEMPTS = 20
const HEALTH_TIMEOUT_MS = 8000

interface CoreRemoteConfig {
  port: number
  token: string
  protocolVersion: string
}

function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false
  )
}

function relayNames(): string[] {
  return process.platform === 'win32' ? ['relay', 'relay.exe'] : ['relay']
}

async function findRelayBinary(): Promise<string | null> {
  const candidates: string[] = []
  const override = process.env.ODELA_RELAY?.trim()
  if (override) candidates.push(override)

  const names = relayNames()
  if (app.isPackaged) {
    for (const name of names) candidates.push(join(process.resourcesPath, 'bin', name))
  } else {
    const appPath = app.getAppPath()
    for (const name of names) {
      candidates.push(
        join(appPath, 'build', 'relay', name),
        resolve(appPath, '..', '..', 'build', 'relay', name),
        resolve(appPath, '..', 'relay', 'build', name)
      )
    }
  }

  for (const candidate of candidates) {
    if (await exists(candidate)) return candidate
  }
  return null
}

async function findApk(): Promise<string | null> {
  const candidates = app.isPackaged
    ? [join(process.resourcesPath, 'mobile', 'mobile.apk')]
    : [
        join(app.getAppPath(), '..', 'mobile', 'dist', 'odela-mobile.apk'),
        join(app.getAppPath(), 'resources', 'mobile.apk'),
        resolve(app.getAppPath(), '..', '..', 'apps', 'mobile', 'dist', 'odela-mobile.apk')
      ]

  for (const candidate of candidates) {
    if (await exists(candidate)) return candidate
  }
  return null
}

const VIRTUAL_INTERFACE = /(vethernet|hyper-v|wsl|docker|vmware|virtualbox|tailscale|wireguard|zerotier|throne|tun|tap|loopback|npcap)/i

function lanAddress(): string | null {
  const candidates: Array<{ address: string; score: number }> = []
  for (const [name, addressesOrUndefined] of Object.entries(networkInterfaces())) {
    if (VIRTUAL_INTERFACE.test(name)) continue
    for (const address of addressesOrUndefined ?? []) {
      if (address.family !== 'IPv4' || address.internal) continue
      if (address.address.startsWith('169.254.')) continue
      const score = address.address.startsWith('192.168.')
        ? 3
        : address.address.startsWith('10.')
          ? 2
          : /^172\.(1[6-9]|2\d|3[01])\./.test(address.address)
            ? 1
            : 0
      candidates.push({ address: address.address, score })
    }
  }
  candidates.sort((a, b) => b.score - a.score)
  return candidates[0]?.address ?? null
}

function portAvailable(port: number): Promise<boolean> {
  const { promise, resolve: resolveAvailable } = Promise.withResolvers<boolean>()
  const server = createServer()
  server.once('error', () => resolveAvailable(false))
  server.listen({ port, host: '0.0.0.0', exclusive: true }, () => {
    server.close(() => resolveAvailable(true))
  })
  return promise
}

async function pickPort(): Promise<number | null> {
  const requested = Number(process.env.ODELA_RELAY_PORT ?? DEFAULT_RELAY_PORT)
  const start =
    Number.isInteger(requested) && requested > 0 && requested < 65536
      ? requested
      : DEFAULT_RELAY_PORT
  // Stay below the ephemeral range so a busy default can still fall back.
  for (let offset = 0; offset < PORT_ATTEMPTS && start + offset < 65536; offset += 1) {
    if (await portAvailable(start + offset)) return start + offset
  }
  return null
}

async function readCoreRemoteConfig(): Promise<CoreRemoteConfig> {
  const { runDir } = resolveCorePaths()
  const file = join(runDir, 'remote.json')

  let raw: string
  try {
    raw = await readFile(file, 'utf8')
  } catch {
    throw new Error('核心尚未开启远程访问（remote.json 不存在）。请先启动核心后重试。')
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('remote.json 内容无效，无法读取核心远程端口。')
  }

  const record = parsed as Partial<CoreRemoteConfig> | null
  const port = record?.port
  const token = record?.token
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('remote.json 缺少有效的 port。')
  }
  if (typeof token !== 'string' || token.length < 16) {
    throw new Error('remote.json 缺少有效的 token。')
  }
  if (record?.protocolVersion !== PROTOCOL_VERSION) {
    throw new Error(
      `核心远程协议版本不兼容（需要 ${PROTOCOL_VERSION}，实际 ${String(record?.protocolVersion ?? '未知')}）。`
    )
  }
  return {
    port,
    token,
    protocolVersion: record.protocolVersion
  }
}

async function delay(ms: number): Promise<void> {
  const { promise, resolve: resolveDelay } = Promise.withResolvers<void>()
  setTimeout(resolveDelay, ms)
  return promise
}

export class RemoteService {
  #info: RemoteAccessInfo = { status: 'idle', apkAvailable: false, protocolVersion: PROTOCOL_VERSION }
  #child: ChildProcess | null = null
  #starting: Promise<RemoteAccessInfo> | null = null
  #token = ''
  readonly #onChange: (info: RemoteAccessInfo) => void

  constructor(onChange: (info: RemoteAccessInfo) => void) {
    this.#onChange = onChange
  }

  getInfo(): RemoteAccessInfo {
    return { ...this.#info }
  }

  start(): Promise<RemoteAccessInfo> {
    if (this.#info.status === 'running') return Promise.resolve(this.getInfo())
    if (!this.#starting) {
      this.#starting = this.#startInternal().finally(() => {
        this.#starting = null
      })
    }
    return this.#starting
  }

  async stop(): Promise<RemoteAccessInfo> {
    const child = this.#child
    this.#child = null
    this.#token = ''
    if (child && child.exitCode === null) child.kill()
    this.#set({
      status: 'idle',
      apkAvailable: this.#info.apkAvailable,
      protocolVersion: PROTOCOL_VERSION
    })
    return this.getInfo()
  }

  close(): void {
    const child = this.#child
    this.#child = null
    this.#token = ''
    if (child && child.exitCode === null) child.kill()
  }

  async #startInternal(): Promise<RemoteAccessInfo> {
    let apk: string | null = null
    this.#set({
      status: 'starting',
      apkAvailable: false,
      protocolVersion: PROTOCOL_VERSION
    })

    try {
      apk = await findApk()
      const core = await readCoreRemoteConfig()
      const relay = await findRelayBinary()
      if (!relay) {
        throw new Error(
          '未找到 relay 可执行文件。开发环境请先运行 just build-relay（build/relay/relay），或设置 ODELA_RELAY。'
        )
      }
      const lan = lanAddress()
      if (!lan) throw new Error('未找到局域网 IPv4 地址，请检查网络连接。')

      const port = await pickPort()
      if (port === null) throw new Error('8787 起的端口都被占用，无法启动中继。')

      if (this.#child) {
        const previous = this.#child
        this.#child = null
        if (previous.exitCode === null) previous.kill()
      }

      const upstream = `http://127.0.0.1:${core.port}`
      const args = [
        '--listen',
        `0.0.0.0:${port}`,
        '--upstream',
        upstream,
        '--token',
        core.token
      ]
      if (apk) args.push('--apk', apk)

      const child = spawn(relay, args, {
        cwd: dirname(relay),
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
      })
      this.#child = child
      this.#token = core.token

      const spawnState: { failure: string | null } = { failure: null }
      let stderrTail = ''
      child.stderr?.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString('utf8')).slice(-2000)
      })
      child.stdout?.resume()
      child.once('error', (error) => {
        spawnState.failure = error.message
      })
      child.once('exit', (code, signal) => {
        if (this.#child !== child) return
        const reason = spawnState.failure ?? `退出码 ${code ?? signal ?? '未知'}`
        const message = this.#redact(`中继进程已退出：${reason}`)
        this.#child = null
        this.#token = ''
        this.#set({
          status: 'error',
          apkAvailable: apk !== null,
          protocolVersion: PROTOCOL_VERSION,
          error: message
        })
      })

      const healthy = await this.#waitHealthy(port, child, () => spawnState.failure)
      if (!healthy) {
        const detail = stderrTail.trim() || spawnState.failure?.trim() || ''
        const message = this.#redact(
          `中继启动失败（${relay}）。${detail ? `输出：${detail}` : '请确认 relay 可执行且端口可用。'}`
        )
        this.#child = null
        this.#token = ''
        if (child.exitCode === null) child.kill()
        throw new Error(message)
      }
      if (this.#child !== child || child.exitCode !== null) {
        throw new Error('中继进程在就绪前退出。')
      }

      const relayUrl = `http://${lan}:${port}/c/${core.token}`
      this.#set({
        status: 'running',
        relayUrl,
        token: core.token,
        installUrl: apk ? `http://${lan}:${port}/app.apk` : undefined,
        lanAddress: lan,
        relayPort: port,
        apkAvailable: apk !== null,
        protocolVersion: PROTOCOL_VERSION
      })
    } catch (error) {
      const message = this.#redact(error instanceof Error ? error.message : '启动中继失败。')
      this.#child = null
      this.#token = ''
      this.#set({
        status: 'error',
        apkAvailable: apk !== null,
        protocolVersion: PROTOCOL_VERSION,
        error: message
      })
    }

    return this.getInfo()
  }

  async #waitHealthy(
    port: number,
    child: ChildProcess,
    spawnFailure: () => string | null
  ): Promise<boolean> {
    const deadline = Date.now() + HEALTH_TIMEOUT_MS
    while (Date.now() < deadline) {
      if (spawnFailure() || child.exitCode !== null) return false
      try {
        const response = await fetch(`http://127.0.0.1:${port}/healthz`, {
          signal: AbortSignal.timeout(500)
        })
        if (response.ok) return true
      } catch {
        // relay is still binding the socket; retry until the deadline.
      }
      await delay(200)
    }
    return false
  }

  #redact(text: string, token = this.#token): string {
    const result = token ? text.split(token).join('***') : text
    return result.replace(/\b[a-f\d]{32,}\b/gi, '***')
  }

  #set(info: RemoteAccessInfo): void {
    this.#info = info
    this.#onChange({ ...info })
  }
}
