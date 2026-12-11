import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import type { SessionSummary } from '../shared/ipc'
import { NotificationService } from './notifications'

const hoisted = vi.hoisted(() => ({
  instances: [] as Array<{
    options: { title: string; body: string }
    click: (() => void) | null
    show: ReturnType<typeof vi.fn>
  }>
}))

vi.mock('electron', () => {
  class TestNotification {
    static isSupported(): boolean {
      return true
    }
    readonly options: { title: string; body: string }
    click: (() => void) | null = null
    show = vi.fn()
    constructor(options: { title: string; body: string }) {
      this.options = options
      hoisted.instances.push(this)
    }
    on(event: string, listener: () => void): void {
      if (event === 'click') this.click = listener
    }
  }
  return { Notification: TestNotification }
})

function session(id: string, title: string): SessionSummary {
  return { id, title } as SessionSummary
}

describe('NotificationService', () => {
  beforeEach(() => {
    hoisted.instances.length = 0
  })

  it('notifies once per completed turn', () => {
    const onClick = vi.fn()
    const window = {
      isFocused: () => false,
      isMinimized: () => false,
      show: vi.fn(),
      focus: vi.fn()
    } as unknown as BrowserWindow
    const service = new NotificationService(() => window, onClick)
    service.setSessions([session('s1', 'Payments')])
    service.handleEvent({
      type: 'session.updated',
      seq: 4,
      sessionId: 's1',
      status: 'done',
      completionSeq: 4
    })
    service.handleEvent({
      type: 'session.updated',
      seq: 4,
      sessionId: 's1',
      status: 'done',
      completionSeq: 4
    })

    expect(hoisted.instances).toHaveLength(1)
    expect(hoisted.instances[0].options).toMatchObject({
      title: 'Session complete',
      body: 'Payments is ready'
    })
    hoisted.instances[0].click?.()
    expect(window.focus).toHaveBeenCalled()
    expect(onClick).toHaveBeenCalledWith('s1')
  })

  it('does not notify while the window is focused', () => {
    const window = {
      isFocused: () => true,
      isMinimized: () => false,
      show: vi.fn(),
      focus: vi.fn()
    } as unknown as BrowserWindow
    const service = new NotificationService(() => window, vi.fn())
    service.handleEvent({ type: 'session.updated', seq: 1, sessionId: 's1', status: 'done' })
    expect(hoisted.instances).toHaveLength(0)
  })

  it('notifies for approvals but not questions', () => {
    const service = new NotificationService(() => null, vi.fn())
    service.handleEvent({
      type: 'ui.requested',
      seq: 2,
      sessionId: 's1',
      request: { id: 'r1', title: 'Allow shell command', kind: 'approval' }
    })
    service.handleEvent({
      type: 'ui.requested',
      seq: 3,
      sessionId: 's1',
      request: { id: 'r2', title: 'Which color?', kind: 'question' }
    })
    expect(hoisted.instances).toHaveLength(1)
    expect(hoisted.instances[0].options.body).toContain('Allow shell command')
  })

  it('adds host notices to the inbox and dedupes the same event', () => {
    const inbox: Array<{ kind: string; title: string; level?: string }> = []
    const service = new NotificationService(
      () => null,
      vi.fn(),
      (item) => inbox.push(item)
    )
    const event = {
      type: 'ui.host',
      seq: 7,
      sessionId: 's1',
      method: 'notify',
      message: 'Build finished',
      level: 'info'
    }
    service.handleEvent(event)
    service.handleEvent(event)
    expect(inbox).toHaveLength(1)
    expect(inbox[0]).toMatchObject({ kind: 'notice', title: 'Build finished', level: 'info' })
  })

  it('adds session errors to the inbox and dedupes them', () => {
    const inbox: Array<{ kind: string; title: string; level?: string }> = []
    const service = new NotificationService(
      () => null,
      vi.fn(),
      (item) => inbox.push(item)
    )
    const event = {
      type: 'error',
      seq: 9,
      sessionId: 's1',
      error: { code: 'internal', message: 'Agent is already processing' }
    }
    service.handleEvent(event)
    service.handleEvent(event)
    expect(inbox).toHaveLength(1)
    expect(inbox[0]).toMatchObject({
      kind: 'notice',
      level: 'error',
      title: 'Agent is already processing'
    })
  })

  it('respects disabled preferences', () => {
    const service = new NotificationService(() => null, vi.fn())
    service.setPreferences({ turnAlerts: false, approvalAlerts: false })
    service.handleEvent({ type: 'session.updated', seq: 1, sessionId: 's1', status: 'done' })
    expect(hoisted.instances).toHaveLength(0)
  })
})
