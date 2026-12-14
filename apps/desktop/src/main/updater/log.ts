import { createLogWriter, type LogLevel } from '../log'

const write = createLogWriter('updater.log')

export function logUpdater(level: LogLevel, ...args: unknown[]): void {
  write(level, ...args)
}

/** electron-updater accepts any logger with info/warn/error/debug methods. */
export const updaterLogger = {
  info: (...args: unknown[]): void => logUpdater('info', ...args),
  warn: (...args: unknown[]): void => logUpdater('warn', ...args),
  error: (...args: unknown[]): void => logUpdater('error', ...args),
  debug: (...args: unknown[]): void => logUpdater('debug', ...args)
}
