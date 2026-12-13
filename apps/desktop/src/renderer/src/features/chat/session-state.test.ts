import { describe, expect, it } from 'vitest'
import type { WorkspaceEvent, WorkspaceSnapshot } from '@shared/protocol'
import { applyEvent, displayMessages, fromSnapshot } from './session-state'

const snapshot: WorkspaceSnapshot = {
  seq: 1,
  session: {
    id: 's1',
    harnessId: 'pi',
    cwd: '/tmp',
    status: 'idle',
    connected: true,
    createdAt: '2026-01-01T00:00:00Z',
    lastSeq: 1,
    completionSeq: 0,
    seenSeq: 0
  },
  messages: [],
  tools: [],
  uiRequests: []
}

function event(value: { type: string; [key: string]: unknown }): WorkspaceEvent {
  return {
    ...value,
    protocolVersion: '1',
    sessionId: 's1',
    seq: 2
  } as WorkspaceEvent
}

describe('session state', () => {
  it('hydrates the message queue from a snapshot', () => {
    const state = fromSnapshot({
      ...snapshot,
      state: {
        queuedMessages: {
          steering: ['focus on errors'],
          followUp: ['run the tests', 'then commit']
        }
      }
    })
    expect(state.queue).toEqual({
      steering: ['focus on errors'],
      followUp: ['run the tests', 'then commit']
    })
  })

  it('normalizes a queue event with empty legacy arrays', () => {
    const state = applyEvent(fromSnapshot(snapshot), event({
      type: 'queue.updated',
      steering: null,
      followUp: null
    }))
    expect(state.queue).toEqual({ steering: [], followUp: [] })
  })

  it('accumulates deltas and replaces them with the completed message', () => {
    const started = applyEvent(fromSnapshot(snapshot), event({
      type: 'message.delta',
      turnId: 't1',
      messageId: 'm1',
      part: 'text',
      delta: 'hel'
    }))
    const more = applyEvent(started, event({
      type: 'message.delta',
      turnId: 't1',
      messageId: 'm1',
      part: 'text',
      delta: 'lo'
    }))

    expect(displayMessages(more)[0]?.message.parts[0]?.text).toBe('hello')

    const done = applyEvent(more, event({
      type: 'message.completed',
      message: {
        id: 'm1',
        sessionId: 's1',
        role: 'assistant',
        parts: [{ id: 'p1', type: 'text', text: 'hello' }],
        createdAt: '2026-01-01T00:00:01Z'
      }
    }))

    expect(displayMessages(done)).toHaveLength(1)
    expect(done.streaming).toEqual({})
  })

  it('tracks live compaction lifecycle', () => {
    const started = applyEvent(fromSnapshot(snapshot), event({
      type: 'compaction.updated',
      phase: 'started',
      compaction: { reason: 'threshold' }
    }))
    expect(started.liveCompaction?.phase).toBe('started')

    const ended = applyEvent(started, event({
      type: 'compaction.updated',
      phase: 'ended',
      compaction: { reason: 'threshold', tokensBefore: 100, tokensAfter: 20 }
    }))
    expect(ended.liveCompaction?.phase).toBe('ended')
    expect(ended.liveCompaction?.compaction.tokensAfter).toBe(20)
  })

  it('tracks retry state and compaction retry progress', () => {
    const waiting = applyEvent(fromSnapshot(snapshot), event({
      type: 'retry.updated',
      retry: {
        active: true,
        status: 'waiting',
        attempt: 1,
        maxAttempts: 3,
        delayMs: 2000,
        message: 'overloaded'
      }
    }))
    expect(waiting.retry?.status).toBe('waiting')

    const retrying = applyEvent(waiting, event({
      type: 'compaction.retry',
      retry: {
        phase: 'scheduled',
        attempt: 1,
        maxAttempts: 3,
        delayMs: 2000,
        message: 'summary failed'
      }
    }))
    expect(retrying.compactionRetry?.phase).toBe('scheduled')

    const done = applyEvent(retrying, event({
      type: 'retry.updated',
      retry: { active: false, status: 'succeeded' }
    }))
    expect(done.retry).toBeNull()

    const started = applyEvent(done, event({
      type: 'compaction.updated',
      phase: 'started',
      compaction: { reason: 'threshold' }
    }))
    expect(started.compactionRetry).toBeNull()
  })

  it('hydrates retry state from a snapshot', () => {
    const state = fromSnapshot({
      ...snapshot,
      state: { retry: { active: true, status: 'waiting', attempt: 2 } }
    })
    expect(state.retry?.attempt).toBe(2)
  })

  it('tracks tool and UI request lifecycles', () => {
    const withTool = applyEvent(fromSnapshot(snapshot), event({
      type: 'tool.started',
      tool: {
        id: 'tool1',
        sessionId: 's1',
        name: 'read',
        status: 'running',
        startedAt: '2026-01-01T00:00:00Z'
      }
    }))
    expect(withTool.tools.tool1?.status).toBe('running')

    const withRequest = applyEvent(withTool, event({
      type: 'ui.requested',
      request: {
        id: 'ui1',
        sessionId: 's1',
        method: 'confirm',
        title: 'Run?',
        createdAt: '2026-01-01T00:00:00Z'
      }
    }))
    expect(withRequest.uiRequests).toHaveLength(1)

    const resolved = applyEvent(withRequest, event({
      type: 'ui.resolved',
      requestId: 'ui1',
      resolution: 'answered'
    }))
    expect(resolved.uiRequests).toHaveLength(0)
  })
  it('marks only an actively appending text stream for the caret', () => {
    const thinking = applyEvent(fromSnapshot(snapshot), event({
      type: 'message.delta',
      turnId: 't1',
      messageId: 'm-caret',
      part: 'thinking',
      delta: 'reasoning'
    }))
    expect(displayMessages(thinking)[0]?.streamingText).toBe(false)
    expect(displayMessages(thinking)[0]?.streamingThinking).toBe(true)

    const thinkingTool = applyEvent(thinking, event({
      type: 'tool.started',
      tool: {
        id: 'tool-thinking',
        sessionId: 's1',
        name: 'read',
        status: 'running',
        startedAt: '2026-01-01T00:00:00Z'
      }
    }))
    expect(displayMessages(thinkingTool)[0]?.streamingThinking).toBe(false)

    const text = applyEvent(thinking, event({
      type: 'message.delta',
      turnId: 't1',
      messageId: 'm-caret',
      part: 'text',
      delta: 'answer'
    }))
    expect(displayMessages(text)[0]?.streamingText).toBe(true)
    expect(displayMessages(text)[0]?.streamingThinking).toBe(false)

    const tool = applyEvent(text, event({
      type: 'tool.started',
      tool: {
        id: 'tool-caret',
        sessionId: 's1',
        name: 'read',
        status: 'running',
        startedAt: '2026-01-01T00:00:00Z'
      }
    }))
    expect(displayMessages(tool)[0]?.streamingText).toBe(false)
  })

  it('records thinking duration when the answer starts', () => {
    const thinking = applyEvent(fromSnapshot(snapshot), event({
      type: 'message.delta',
      turnId: 't1',
      messageId: 'm-duration',
      part: 'thinking',
      delta: 'reasoning'
    }))
    expect(thinking.thinkingStartedAt['m-duration']).toBeTypeOf('number')

    const answered = applyEvent(thinking, event({
      type: 'message.delta',
      turnId: 't1',
      messageId: 'm-duration',
      part: 'text',
      delta: 'answer'
    }))

    expect(answered.thinkingDurations['m-duration']).toBeGreaterThanOrEqual(1)
    expect(displayMessages(answered)[0]?.thinkingDuration).toBe(
      answered.thinkingDurations['m-duration']
    )
  })

})
