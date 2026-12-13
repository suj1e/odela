import { describe, expect, it } from 'vitest'
import type { WorkspaceUiRequest } from '@shared/protocol'
import { requestKind, secondsLeft, timeoutProgress } from './ui-request'

const createdAt = '2026-01-01T00:00:00.000Z'
const created = Date.parse(createdAt)

function request(overrides: Partial<WorkspaceUiRequest> = {}): WorkspaceUiRequest {
  return {
    id: 'request-1',
    sessionId: 'session-1',
    method: 'select',
    title: 'Pick one',
    createdAt,
    ...overrides
  }
}

describe('requestKind', () => {
  it('treats confirm as approval and other methods as questions', () => {
    expect(requestKind(request({ method: 'confirm' }))).toBe('approval')
    expect(requestKind(request({ method: 'select' }))).toBe('question')
    expect(requestKind(request({ method: 'input' }))).toBe('question')
    expect(requestKind(request({ method: 'editor' }))).toBe('question')
  })

  it('prefers an explicit kind from core', () => {
    expect(requestKind(request({ method: 'select', kind: 'approval' }))).toBe('approval')
    expect(requestKind(request({ method: 'confirm', kind: 'question' }))).toBe('question')
  })
})

describe('secondsLeft', () => {
  it('returns null without a timeout', () => {
    expect(secondsLeft(request(), created)).toBeNull()
    expect(secondsLeft(request({ timeoutMs: 0 }), created)).toBeNull()
  })

  it('counts down and stops at zero', () => {
    const pending = request({ timeoutMs: 12_000 })
    expect(secondsLeft(pending, created)).toBe(12)
    expect(secondsLeft(pending, created + 5_500)).toBe(7)
    expect(secondsLeft(pending, created + 20_000)).toBe(0)
  })

  it('ignores an invalid createdAt', () => {
    expect(secondsLeft(request({ createdAt: 'not-a-date', timeoutMs: 12_000 }), created)).toBeNull()
  })
})

describe('timeoutProgress', () => {
  it('returns null without a timeout', () => {
    expect(timeoutProgress(request(), created)).toBeNull()
  })

  it('runs from 100 to 0 and clamps', () => {
    const pending = request({ timeoutMs: 10_000 })
    expect(timeoutProgress(pending, created)).toBe(100)
    expect(timeoutProgress(pending, created + 4_000)).toBe(60)
    expect(timeoutProgress(pending, created + 20_000)).toBe(0)
    expect(timeoutProgress(pending, created - 5_000)).toBe(100)
  })
})
