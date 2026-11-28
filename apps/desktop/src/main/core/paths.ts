import { app } from 'electron'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'

export interface CorePaths {
  runDir: string
  socketPath: string
  tokenPath: string
  connectPath: string
  stateDir: string
  logPath: string
}

function coreRunDir(): string {
  const home = homedir()

  if (process.platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'odela', 'run')
  }

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA ?? join(home, 'AppData', 'Local')
    return join(localAppData, 'odela', 'run')
  }

  const runtime = process.env.XDG_RUNTIME_DIR
  if (runtime) return join(runtime, 'odela')

  const stateHome = process.env.XDG_STATE_HOME ?? join(home, '.local', 'state')
  return join(stateHome, 'odela', 'run')
}

function coreStateDir(): string {
  const home = homedir()

  if (process.platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'odela', 'core')
  }

  if (process.platform === 'win32') {
    const appData = process.env.APPDATA ?? join(home, 'AppData', 'Roaming')
    return join(appData, 'odela', 'core')
  }

  const configHome = process.env.XDG_CONFIG_HOME ?? join(home, '.config')
  return join(configHome, 'odela', 'core')
}

function windowsPipeName(socketPath: string): string {
  const digest = createHash('sha256').update(socketPath).digest('hex').slice(0, 16)
  return `\\\\.\\pipe\\odela-core-${digest}`
}

export function resolveCorePaths(): CorePaths {
  const runDir = coreRunDir()
  const socketPath = join(runDir, 'core.sock')
  const tokenPath = join(runDir, 'core.token')

  return {
    runDir,
    socketPath,
    tokenPath,
    connectPath: process.platform === 'win32' ? windowsPipeName(socketPath) : socketPath,
    stateDir: coreStateDir(),
    logPath: join(app.getPath('userData'), 'logs', 'core.log')
  }
}
