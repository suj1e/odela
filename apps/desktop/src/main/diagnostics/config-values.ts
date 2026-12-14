export interface DiagnosticsConfig {
  mainLog: boolean
  crashDumps: boolean
  chromiumLog: boolean
}

export const DEFAULT_DIAGNOSTICS: DiagnosticsConfig = {
  mainLog: true,
  crashDumps: true,
  chromiumLog: false
}

function envFlag(env: NodeJS.ProcessEnv, name: string): boolean | null {
  const value = env[name]
  if (value === undefined) return null
  return !/^(0|false|off|no)$/i.test(value.trim())
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

export function resolveDiagnosticsConfig(
  stored: Record<string, unknown>,
  env: NodeJS.ProcessEnv = process.env
): DiagnosticsConfig {
  if (envFlag(env, 'ODELA_DIAGNOSTICS') === false) {
    return { mainLog: false, crashDumps: false, chromiumLog: false }
  }

  return {
    mainLog: envFlag(env, 'ODELA_MAIN_LOG') ?? readBoolean(stored.mainLog, DEFAULT_DIAGNOSTICS.mainLog),
    crashDumps:
      envFlag(env, 'ODELA_CRASH_DUMPS') ??
      readBoolean(stored.crashDumps, DEFAULT_DIAGNOSTICS.crashDumps),
    chromiumLog:
      envFlag(env, 'ODELA_CHROMIUM_LOG') ??
      readBoolean(stored.chromiumLog, DEFAULT_DIAGNOSTICS.chromiumLog)
  }
}
