import { appendFile, mkdir, rename, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app } from 'electron'

const MAX_LOG_BYTES = 1024 * 1024

let prepared: Promise<void> | null = null
let queue: Promise<void> = Promise.resolve()

function logFile(): string {
  return join(app.getPath('userData'), 'logs', 'updater.log')
}

function prepare(): Promise<void> {
  if (prepared) return prepared
  prepared = (async () => {
    await mkdir(dirname(logFile()), { recursive: true, mode: 0o700 })
    try {
      const info = await stat(logFile())
      if (info.size > MAX_LOG_BYTES) await rename(logFile(), `${logFile()}.1`)
    } catch {
      // first run or rotation raced another writer
    }
  })().catch(() => {})
  return prepared
}

function format(args: unknown[]): string {
  return args
    .map((value) => {
      if (typeof value === 'string') return value
      if (value instanceof Error) return value.stack ?? value.message
      try {
        return JSON.stringify(value)
      } catch {
        return String(value)
      }
    })
    .join(' ')
}

export function logUpdater(level: 'debug' | 'info' | 'warn' | 'error', ...args: unknown[]): void {
  const line = `${new Date().toISOString()} ${level.toUpperCase()} ${format(args)}\n`
  queue = queue
    .then(() => prepare())
    .then(() => appendFile(logFile(), line, { mode: 0o600 }))
    .catch(() => {})
}

/** electron-updater accepts any logger with info/warn/error/debug methods. */
export const updaterLogger = {
  info: (...args: unknown[]): void => logUpdater('info', ...args),
  warn: (...args: unknown[]): void => logUpdater('warn', ...args),
  error: (...args: unknown[]): void => logUpdater('error', ...args),
  debug: (...args: unknown[]): void => logUpdater('debug', ...args)
}
