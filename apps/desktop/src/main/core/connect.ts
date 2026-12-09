import { setTimeout as delay } from 'node:timers/promises'
import { CoreAuthError, CoreClient } from './client'
import { findCoreBinary, isCoreRunning, ensureCoreRunning } from './launch'
import { findCoreProcessIds } from './process'
import { type CorePaths, resolveCorePaths } from './paths'
import { readCoreToken } from './token'

const TOKEN_READ_ATTEMPTS = 10
const TOKEN_READ_DELAY_MS = 50
const STOP_TIMEOUT_MS = 10_000
const STOP_POLL_MS = 100

async function readTokenWithRetry(paths: CorePaths): Promise<string> {
  let lastError: unknown
  for (let attempt = 0; attempt < TOKEN_READ_ATTEMPTS; attempt += 1) {
    try {
      return await readCoreToken(paths.tokenPath)
    } catch (error) {
      lastError = error
      await delay(TOKEN_READ_DELAY_MS)
    }
  }
  throw lastError
}

async function openClient(paths: CorePaths): Promise<CoreClient> {
  const token = await readTokenWithRetry(paths)
  const client = new CoreClient({ connectPath: paths.connectPath, token })

  try {
    await client.connect()
    return client
  } catch (error) {
    client.close()
    if (!(error instanceof CoreAuthError)) throw error
  }

  const refreshed = await readTokenWithRetry(paths)
  const retry = new CoreClient({ connectPath: paths.connectPath, token: refreshed })
  try {
    await retry.connect()
    return retry
  } catch (error) {
    retry.close()
    throw error
  }
}

async function stopCore(paths: CorePaths, expectedVersion: string): Promise<void> {
  if (!(await isCoreRunning(paths))) return

  try {
    await stopRunningCore(paths)
  } catch {
    throw new Error(`old odela-core did not stop after the ${expectedVersion} upgrade`)
  }
}

/**
 * Stops the running core daemon so an installer can replace its binary.
 * Resolves once the socket is free and the process has exited.
 */
export async function stopRunningCore(paths: CorePaths = resolveCorePaths()): Promise<void> {
  if (!(await isCoreRunning(paths))) return

  const executable = findCoreBinary()
  const pids = await findCoreProcessIds(executable)
  if (pids.length === 0) {
    throw new Error('running odela-core process could not be found')
  }

  console.warn(`[core] stopping core processes ${pids.join(', ')}`)
  for (const pid of pids) {
    try {
      process.kill(pid, 'SIGTERM')
    } catch (error) {
      console.warn(`[core] could not terminate core process ${pid}`, error)
    }
  }

  const gracefulDeadline = Date.now() + STOP_TIMEOUT_MS
  while (Date.now() < gracefulDeadline) {
    if (!(await isCoreRunning(paths, 200))) return
    await delay(STOP_POLL_MS)
  }

  for (const pid of pids) {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // The process may have exited between the probe and the force kill.
    }
  }
  const forceDeadline = Date.now() + 2_000
  while (Date.now() < forceDeadline) {
    if (!(await isCoreRunning(paths, 200))) return
    await delay(STOP_POLL_MS)
  }
  throw new Error('old odela-core did not stop')
}

export async function connectCore(expectedVersion?: string): Promise<CoreClient> {
  const paths = resolveCorePaths()
  await ensureCoreRunning(paths)
  const client = await openClient(paths)
  if (!expectedVersion || client.version === expectedVersion) return client

  const actualVersion = client.version ?? 'legacy'
  client.close()
  console.warn(`[core] version ${actualVersion} does not match ${expectedVersion}; replacing core`)
  await stopCore(paths, expectedVersion)
  await ensureCoreRunning(paths)

  const restarted = await openClient(paths)
  if (restarted.version === expectedVersion) return restarted

  const restartedVersion = restarted.version ?? 'legacy'
  restarted.close()
  throw new Error(`core version ${restartedVersion} still does not match ${expectedVersion}`)
}
