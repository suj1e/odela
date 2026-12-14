import { describe, expect, it } from 'vitest'
import { chatActivityPhase, type ChatActivityInput } from './activity-phase'

const running: ChatActivityInput = {
  running: true,
  error: false,
  awaitingReply: false,
  uiRequestCount: 0,
  hasAssistantMessage: true,
  hasActiveText: false,
  hasActiveThinking: false,
  hasRunningTool: false
}

describe('chatActivityPhase', () => {
  it('shows the pending reply wait even when a previous assistant message exists', () => {
    expect(chatActivityPhase({ ...running, awaitingReply: true })).toBe('pending-reply')
  })

  it('shows between steps when the turn is running without visible activity', () => {
    expect(chatActivityPhase(running)).toBe('between-steps')
  })

  it('hides while text, thinking or a tool is visibly active', () => {
    expect(chatActivityPhase({ ...running, hasActiveText: true })).toBeNull()
    expect(chatActivityPhase({ ...running, hasActiveThinking: true })).toBeNull()
    expect(chatActivityPhase({ ...running, hasRunningTool: true })).toBeNull()
  })

  it('hides while a stream is active even when the reply is still pending', () => {
    expect(chatActivityPhase({ ...running, awaitingReply: true, hasActiveText: true })).toBeNull()
    expect(chatActivityPhase({ ...running, awaitingReply: true, hasActiveThinking: true })).toBeNull()
    expect(chatActivityPhase({ ...running, awaitingReply: true, hasRunningTool: true })).toBeNull()
  })

  it('hides when not running, failed or blocked on a UI request', () => {
    expect(chatActivityPhase({ ...running, running: false })).toBeNull()
    expect(chatActivityPhase({ ...running, error: true })).toBeNull()
    expect(chatActivityPhase({ ...running, uiRequestCount: 1 })).toBeNull()
  })

  it('hides when there is no assistant message and no pending reply', () => {
    expect(chatActivityPhase({ ...running, hasAssistantMessage: false })).toBeNull()
  })
})
