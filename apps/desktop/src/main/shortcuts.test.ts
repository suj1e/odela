import { describe, expect, it, vi } from 'vitest'
import { GLOBAL_SHORTCUT_ACCELERATOR, ShortcutController } from './shortcuts'

describe('ShortcutController', () => {
  it('registers/unregisters the fixed accelerator when enabled', () => {
    const register = vi.fn(() => true)
    const unregister = vi.fn()
    const toggle = vi.fn()
    const controller = new ShortcutController({ register, unregister }, toggle)
    expect(controller.apply(true)).toEqual({ state: 'registered' })
    expect(register).toHaveBeenCalledWith(GLOBAL_SHORTCUT_ACCELERATOR, toggle)
    expect(controller.apply(false)).toEqual({ state: 'disabled' })
    expect(unregister).toHaveBeenCalledWith(GLOBAL_SHORTCUT_ACCELERATOR)
    controller.dispose()
    expect(unregister).toHaveBeenCalledTimes(3)
  })

  it('reports conflict failure without faking success and can be disabled', () => {
    const register = vi.fn(() => false)
    const unregister = vi.fn()
    const controller = new ShortcutController({ register, unregister }, vi.fn())
    const failed = controller.apply(true)
    expect(failed.state).toBe('failed')
    expect(failed.error).toContain('全局快捷键注册失败')
    expect(controller.apply(false)).toEqual({ state: 'disabled' })
  })

  it('catches adapter exceptions', () => {
    const controller = new ShortcutController(
      {
        register: () => {
          throw new Error('Wayland')
        },
        unregister: vi.fn(),
      },
      vi.fn(),
    )
    expect(controller.apply(true).state).toBe('failed')
  })
})
