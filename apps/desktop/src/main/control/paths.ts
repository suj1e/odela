import { homedir } from 'node:os'
import { join } from 'node:path'
import { socketListenPath } from '../named-pipe'

export interface ControlPaths {
  runDir: string
  socketPath: string
  tokenPath: string
  listenPath: string
}

function controlUserDataDir(): string {
  const home = homedir()

  if (process.platform === 'linux') {
    if (process.env.XDG_RUNTIME_DIR) return join(process.env.XDG_RUNTIME_DIR, 'odela')
    const stateHome = process.env.XDG_STATE_HOME ?? join(home, '.local', 'state')
    return join(stateHome, 'odela')
  }

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA ?? join(home, 'AppData', 'Local')
    return join(localAppData, 'odela')
  }

  return join(home, 'Library', 'Application Support', 'odela')
}

export function resolveControlPaths(): ControlPaths {
  const runDir = join(controlUserDataDir(), 'run')
  const socketPath = join(runDir, 'control.sock')
  const tokenPath = join(runDir, 'control.token')

  return {
    runDir,
    socketPath,
    tokenPath,
    listenPath: socketListenPath('odela-control', socketPath)
  }
}
