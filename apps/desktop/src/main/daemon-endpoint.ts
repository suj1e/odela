import { posix } from 'node:path'
import { homedir } from 'node:os'

/**
 * 解析 odela daemon 的本地 socket 端点（contracts/README.md「本地 socket 路径」）：
 * - ODELA_SOCKET 非空优先；
 * - Unix: <ODELA_HOME>/odela.sock，ODELA_HOME 默认 ~/.odela；
 * - Windows: \\.\pipe\odela。
 */
export function resolveDaemonEndpoint(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  home: string = homedir(),
): string {
  const override = env.ODELA_SOCKET?.trim()
  if (override) return override
  if (platform === 'win32') return '\\\\.\\pipe\\odela'
  const rawHome = env.ODELA_HOME?.trim() || posix.join(home.replace(/\\/g, '/'), '.odela')
  const odelaHome = rawHome.startsWith('~/') ? posix.join(home, rawHome.slice(2)) : rawHome
  return posix.join(odelaHome, 'odela.sock')
}
