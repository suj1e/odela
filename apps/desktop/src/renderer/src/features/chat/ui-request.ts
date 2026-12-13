import type { WorkspaceUiRequest } from '@shared/protocol'

export type UiRequestKind = 'approval' | 'question'

export function requestKind(request: WorkspaceUiRequest): UiRequestKind {
  if (request.kind === 'approval' || request.kind === 'question') return request.kind
  return request.method === 'confirm' ? 'approval' : 'question'
}

function deadline(request: WorkspaceUiRequest): number | null {
  if (!request.timeoutMs || request.timeoutMs <= 0) return null
  const createdAt = Date.parse(request.createdAt)
  if (!Number.isFinite(createdAt)) return null
  return createdAt + request.timeoutMs
}

export function secondsLeft(request: WorkspaceUiRequest, now: number): number | null {
  const end = deadline(request)
  if (end === null) return null
  return Math.max(0, Math.ceil((end - now) / 1000))
}

export function timeoutProgress(request: WorkspaceUiRequest, now: number): number | null {
  const end = deadline(request)
  if (end === null || request.timeoutMs === undefined) return null
  const remaining = Math.max(0, end - now)
  return Math.max(0, Math.min(100, (remaining / request.timeoutMs) * 100))
}
