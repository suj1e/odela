export class DaemonRpcError extends Error {
  readonly code?: number
  readonly kind?: string

  constructor(message: string, code?: number, kind?: string) {
    super(message)
    this.name = 'DaemonRpcError'
    this.code = code
    this.kind = kind
  }
}

/** 把 Node socket 错误转成可展示的中文文案，不把内部路径暴露到界面。 */
export function describeSocketError(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : ''
  if (code === 'ECONNREFUSED' || code === 'ENOENT') {
    return '无法连接 odela daemon，请确认 daemon 已启动'
  }
  if (code === 'ETIMEDOUT') return '连接 odela daemon 超时，请重试'
  if (code === 'EACCES') return '没有权限连接 odela daemon'
  return '与 odela daemon 的连接异常'
}
