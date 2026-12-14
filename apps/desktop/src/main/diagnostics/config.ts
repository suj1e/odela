import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import {
  DEFAULT_DIAGNOSTICS,
  resolveDiagnosticsConfig,
  type DiagnosticsConfig
} from './config-values'

export { DEFAULT_DIAGNOSTICS, type DiagnosticsConfig } from './config-values'

/**
 * Read `userData/diagnostics.json` before Electron is ready. The file exists so
 * a support session can turn diagnostics on/off without a rebuild; env vars
 * override it for a one-off launch.
 */
export function readDiagnosticsConfig(): DiagnosticsConfig {
  const file = join(app.getPath('userData'), 'diagnostics.json')
  let stored: Record<string, unknown> = {}
  try {
    stored = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
    if (missing) {
      try {
        mkdirSync(app.getPath('userData'), { recursive: true, mode: 0o700 })
        writeFileSync(
          file,
          `${JSON.stringify({ version: 1, ...DEFAULT_DIAGNOSTICS }, null, 2)}\n`,
          { mode: 0o600 }
        )
      } catch {
        // read-only profile: defaults still apply
      }
    } else {
      console.error('[diagnostics] diagnostics.json is not valid JSON; using defaults')
    }
  }

  return resolveDiagnosticsConfig(stored)
}
