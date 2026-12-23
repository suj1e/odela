// JSON-RPC 2.0 行协议编解码（NDJSON）。

export interface JsonRpcErrorPayload {
  code?: number
  message?: string
  data?: { kind?: string }
}

export type JsonRpcIncoming =
  | { kind: 'response'; id: number | string | null; result?: unknown; error?: JsonRpcErrorPayload }
  | { kind: 'notification'; method: string; params?: unknown }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function serializeRequest(id: number, method: string, params: unknown): string {
  return `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
}

export function serializeSubscribe(id: number): string {
  return serializeRequest(id, 'events.subscribe', {})
}

export function parseJsonRpcLine(line: string): JsonRpcIncoming | null {
  const trimmed = line.trim()
  if (!trimmed) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return null
  }
  if (!isRecord(parsed)) return null
  if ('id' in parsed && ('result' in parsed || 'error' in parsed)) {
    const rawId = parsed.id
    const id = typeof rawId === 'number' || typeof rawId === 'string' ? rawId : null
    const error = isRecord(parsed.error)
      ? {
          code: typeof parsed.error.code === 'number' ? parsed.error.code : undefined,
          message: typeof parsed.error.message === 'string' ? parsed.error.message : undefined,
          data: isRecord(parsed.error.data)
            ? { kind: typeof parsed.error.data.kind === 'string' ? parsed.error.data.kind : undefined }
            : undefined,
        }
      : undefined
    return { kind: 'response', id, result: parsed.result, error }
  }
  if (typeof parsed.method === 'string') {
    return { kind: 'notification', method: parsed.method, params: parsed.params }
  }
  return null
}

/** 按换行切分累计缓冲区，返回完整行与剩余片段。 */
export function drainLines(buffer: string): { lines: string[]; rest: string } {
  const parts = buffer.split('\n')
  const rest = parts.pop() ?? ''
  return { lines: parts.filter((line) => line.trim().length > 0), rest }
}
