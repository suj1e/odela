import { describe, expect, it, vi } from 'vitest'
import { acquireSingleInstance } from './single-instance'

describe('acquireSingleInstance', () => {
  it('quits when the lock is unavailable', () => {
    const app = { requestSingleInstanceLock: vi.fn(() => false), quit: vi.fn(), on: vi.fn() }
    expect(acquireSingleInstance(app, vi.fn())).toBe(false)
    expect(app.quit).toHaveBeenCalled()
    expect(app.on).not.toHaveBeenCalled()
  })

  it('focuses existing window on second-instance', () => {
    const onSecond = vi.fn()
    const listeners: Array<() => void> = []
    const app = {
      requestSingleInstanceLock: vi.fn(() => true),
      quit: vi.fn(),
      on: vi.fn((_event: 'second-instance', cb: () => void) => {
        listeners.push(cb)
      }),
    }
    expect(acquireSingleInstance(app, onSecond)).toBe(true)
    listeners[0]?.()
    expect(onSecond).toHaveBeenCalled()
    expect(app.quit).not.toHaveBeenCalled()
  })
})
