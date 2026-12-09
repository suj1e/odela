import { app } from 'electron'
import { mainT } from '../i18n'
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
    throw new Error(mainT('remote.missingState'))
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error(mainT('remote.invalidState'))
  }

  const record = parsed as Partial<CoreRemoteConfig> | null
  const port = record?.port
  const token = record?.token
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(mainT('remote.missingPort'))
  }
  if (typeof token !== 'string' || token.length < 16) {
    throw new Error(mainT('remote.missingToken'))
  }
  if (record?.protocolVersion !== PROTOCOL_VERSION) {
    throw new Error(
      mainT('remote.protocolMismatch', {
        expected: String(PROTOCOL_VERSION),
        actual: String(record?.protocolVersion ?? 'unknown')
      })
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
  #info: RemoteAccessInfo = { status: 'idle', protocolVersion: PROTOCOL_VERSION }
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

  /** Stops relay and waits for the binary lock to clear before an update installs. */
  async shutdown(): Promise<void> {
    const child = this.#child
    this.#child = null
    this.#token = ''
    this.#set({
      status: 'idle',
      protocolVersion: PROTOCOL_VERSION
    })
    if (!child || child.exitCode !== null) return

    const { promise, resolve } = Promise.withResolvers<void>()
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL')
      } catch {
        // already gone
      }
      resolve()
    }, 3_000)
    child.once('exit', () => {
      clearTimeout(timer)
      resolve()
    })
    try {
      child.kill()
    } catch {
      clearTimeout(timer)
      resolve()
    }
    await promise
  }

  async #startInternal(): Promise<RemoteAccessInfo> {
    this.#set({
      status: 'starting',
      protocolVersion: PROTOCOL_VERSION
    })

    try {
      const core = await readCoreRemoteConfig()
      const relay = await findRelayBinary()
      if (!relay) {
        throw new Error(
          mainT('remote.relayMissing')
        )
      }
      const lan = lanAddress()
      if (!lan) throw new Error(mainT('remote.noLan'))

      const port = await pickPort()
      if (port === null) throw new Error(mainT('remote.portsBusy'))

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
        const reason = spawnState.failure ?? mainT('remote.exitCode', {
          code: String(code ?? signal ?? 'unknown')
        })
        const message = this.#redact(mainT('remote.processExited', { reason }))
        this.#child = null
        this.#token = ''
        this.#set({
          status: 'error',
          protocolVersion: PROTOCOL_VERSION,
          error: message
        })
      })

      const healthy = await this.#waitHealthy(port, child, () => spawnState.failure)
      if (!healthy) {
        const detail = stderrTail.trim() || spawnState.failure?.trim() || ''
        const message = this.#redact(
          detail
            ? mainT('remote.startFailedOutput', { relay, detail })
            : mainT('remote.startFailed', { relay })
        )
        this.#child = null
        this.#token = ''
        if (child.exitCode === null) child.kill()
        throw new Error(message)
      }
      if (this.#child !== child || child.exitCode !== null) {
        throw new Error(mainT('remote.exitedBeforeReady'))
      }

      const relayUrl = `http://${lan}:${port}/c/${core.token}`
      this.#set({
        status: 'running',
        relayUrl,
        token: core.token,
        lanAddress: lan,
        relayPort: port,
        protocolVersion: PROTOCOL_VERSION
      })
    } catch (error) {
      const message = this.#redact(error instanceof Error ? error.message : mainT('remote.startFallback'))
      this.#child = null
      this.#token = ''
      this.#set({
        status: 'error',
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
