import { appendFile, mkdir, rename, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app } from 'electron'

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

const MAX_LOG_BYTES = 1024 * 1024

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

/**
 * Appends one line per entry to `userData/logs/<fileName>`, serialized so
 * concurrent lifecycle events cannot interleave, and rotated at 1 MB.
 */
export function createLogWriter(fileName: string): (level: LogLevel, ...args: unknown[]) => void {
  const file = (): string => join(app.getPath('userData'), 'logs', fileName)
  let prepared: Promise<void> | null = null
  let queue: Promise<void> = Promise.resolve()

  function prepare(): Promise<void> {
    if (prepared) return prepared
    prepared = (async () => {
      await mkdir(dirname(file()), { recursive: true, mode: 0o700 })
      try {
        const info = await stat(file())
        if (info.size > MAX_LOG_BYTES) await rename(file(), `${file()}.1`)
      } catch {
        // first run or rotation raced another writer
      }
    })().catch(() => {})
    return prepared
  }

  return (level, ...args) => {
    const line = `${new Date().toISOString()} ${level.toUpperCase()} ${format(args)}\n`
    queue = queue
      .then(() => prepare())
      .then(() => appendFile(file(), line, { mode: 0o600 }))
      .catch(() => {})
  }
}
