import { app } from 'electron'
import { spawn } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync } from 'node:fs'
import { connect } from 'node:net'
import { dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { CorePaths } from './paths'

const CONNECT_TIMEOUT_MS = 2_000
const LAUNCH_POLL_MS = 100
const LAUNCH_TIMEOUT_MS = 3_000

export class CoreUnavailableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'CoreUnavailableError'
  }
}

function probe(socketPath: string, timeoutMs: number): Promise<boolean> {
  const { promise, resolve } = Promise.withResolvers<boolean>()
  const socket = connect({ path: socketPath })
  let settled = false

  const finish = (ok: boolean): void => {
    if (settled) return
    settled = true
    socket.destroy()
    resolve(ok)
  }

  socket.setTimeout(timeoutMs)
  socket.once('connect', () => finish(true))
  socket.once('timeout', () => finish(false))
  socket.once('error', () => finish(false))
  return promise
}

function coreBinaryCandidates(): string[] {
  const candidates: string[] = []
  if (process.env.ODELA_CORED) candidates.push(process.env.ODELA_CORED)

  // package.mjs 在 Windows 产出 cored.exe；`just build-core` 的 -o 是字面路径，
  // 可能叫 cored，所以两个都试。
  const names = process.platform === 'win32' ? ['cored', 'cored.exe'] : ['cored']
  for (const name of names) {
    candidates.push(join(process.resourcesPath, 'bin', name))
    candidates.push(join(app.getAppPath(), '..', '..', 'build', 'core', name))
    candidates.push(join(process.cwd(), 'build', 'core', name))
  }
  return candidates
}

export function findCoreBinary(): string {
  for (const candidate of coreBinaryCandidates()) {
    if (existsSync(candidate)) return candidate
  }
  throw new CoreUnavailableError('cored binary not found')
}

function launchCore(paths: CorePaths): void {
  const binary = findCoreBinary()
  mkdirSync(dirname(paths.logPath), { recursive: true, mode: 0o700 })

  const logFd = openSync(paths.logPath, 'a', 0o600)
  try {
    const child = spawn(binary, [], {
      detached: true,
      stdio: ['ignore', logFd, logFd],
      windowsHide: true,
      env: process.env
    })
    child.unref()
  } finally {
    closeSync(logFd)
  }
}

export function isCoreRunning(paths: CorePaths, timeoutMs = 500): Promise<boolean> {
  return probe(paths.connectPath, timeoutMs)
}

async function waitForCore(paths: CorePaths): Promise<void> {
  const deadline = Date.now() + LAUNCH_TIMEOUT_MS
  while (Date.now() < deadline) {
    if (await probe(paths.connectPath, LAUNCH_POLL_MS)) return
    await delay(LAUNCH_POLL_MS)
  }
  throw new CoreUnavailableError('cored did not become ready')
}

export async function ensureCoreRunning(paths: CorePaths): Promise<void> {
  if (await probe(paths.connectPath, CONNECT_TIMEOUT_MS)) return

  launchCore(paths)
  await waitForCore(paths)
}
