import { setTimeout as delay } from 'node:timers/promises'
import { CoreAuthError, CoreClient } from './client'
import { ensureCoreRunning } from './launch'
import { type CorePaths, resolveCorePaths } from './paths'
import { readCoreToken } from './token'

const TOKEN_READ_ATTEMPTS = 10
const TOKEN_READ_DELAY_MS = 50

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

export async function connectCore(): Promise<CoreClient> {
  const paths = resolveCorePaths()
  await ensureCoreRunning(paths)

  const token = await readTokenWithRetry(paths)
  const client = new CoreClient({ connectPath: paths.connectPath, token })

  try {
    await client.connect()
    return client
  } catch (error) {
    if (!(error instanceof CoreAuthError)) throw error
  }

  const refreshed = await readTokenWithRetry(paths)
  const retry = new CoreClient({ connectPath: paths.connectPath, token: refreshed })
  await retry.connect()
  return retry
}
