import { createHash } from 'node:crypto'

// Windows 只能 listen/connect 命名管道，socket 文件路径只作为稳定的散列输入，
// 与 Go 侧 internal/control、core 的 pipeName 保持同一格式。Unix 直接用 socket 文件。
export function socketListenPath(prefix: string, socketPath: string): string {
  if (process.platform !== 'win32') return socketPath
  const digest = createHash('sha256').update(socketPath).digest('hex').slice(0, 16)
  return `\\\\.\\pipe\\${prefix}-${digest}`
}
