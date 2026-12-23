import { spawn } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import net from 'node:net'
import { delimiter, dirname, join } from 'node:path'

export interface DaemonLaunchOptions {
  isPackaged: boolean
  resourcesPath: string
  executablePath: string
  env?: NodeJS.ProcessEnv
  platform?: NodeJS.Platform
}

function isExecutable(file: string, platform: NodeJS.Platform): boolean {
  try {
    accessSync(file, platform === 'win32' ? constants.F_OK : constants.X_OK)
    return true
  } catch {
    return false
  }
}

/** 查找 odelad：打包 resources/bin -> 应用可执行文件同目录 -> PATH。 */
export function findDaemonBinary(options: DaemonLaunchOptions): string | null {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  const name = platform === 'win32' ? 'odelad.exe' : 'odelad'
  const candidates: string[] = []
  if (options.isPackaged) candidates.push(join(options.resourcesPath, 'bin', name))
  candidates.push(join(dirname(options.executablePath), name))

  const searchPath = env.PATH ?? env.Path ?? ''
  for (const dir of searchPath.split(delimiter)) {
    if (dir) candidates.push(join(dir, name))
  }
  for (const candidate of candidates) {
    if (isExecutable(candidate, platform)) return candidate
  }
  return null
}

/** 探测 daemon socket 是否已可连接（短超时，不阻塞界面）。 */
export function probeDaemonEndpoint(endpoint: string, timeoutMs = 400): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false
    const socket = net.createConnection(endpoint)
    const finish = (ready: boolean) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      socket.removeAllListeners()
      socket.destroy()
      resolve(ready)
    }
    const timer = setTimeout(() => finish(false), timeoutMs)
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
  })
}

async function waitForDaemonEndpoint(endpoint: string, timeoutMs = 2_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await probeDaemonEndpoint(endpoint, 300)) return true
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  return false
}

/** 分离式启动 odelad serve；只等 spawn 事件，不等待 daemon 退出。 */
export function spawnDaemon(binary: string, endpoint: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, ['serve'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: { ...process.env, ODELA_SOCKET: endpoint },
    })
    let settled = false
    const finish = (error?: Error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error) {
        reject(error)
      } else {
        child.unref()
        resolve()
      }
    }
    const timer = setTimeout(() => finish(new Error('启动 odelad 超时')), 1_500)
    child.once('error', (error) => finish(error))
    child.once('spawn', () => finish())
  })
}

/**
 * 连接失败（daemon 未运行）时按需拉起：先探活 socket，找不到/启动失败返回清晰文案。
 * 返回 null 表示已启动或 socket 已就绪。
 */
export async function startDaemonIfNeeded(
  options: DaemonLaunchOptions,
  endpoint: string,
): Promise<string | null> {
  if (await probeDaemonEndpoint(endpoint)) return null
  const binary = findDaemonBinary(options)
  if (!binary) {
    return '未找到 odelad 可执行文件。请先安装/构建 odelad，或将其目录加入 PATH 后重试。'
  }
  try {
    await spawnDaemon(binary, endpoint)
  } catch (error) {
    const detail = error instanceof Error ? error.message : '未知错误'
    return `无法启动 odelad：${detail}`
  }
  const ready = await waitForDaemonEndpoint(endpoint)
  return ready ? null : 'odelad 已启动但 socket 尚未就绪，正在继续重连…'
}
