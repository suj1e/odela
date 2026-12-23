export const GLOBAL_SHORTCUT_ACCELERATOR = 'CommandOrControl+Shift+O'

export type ShortcutState = 'registered' | 'disabled' | 'failed'

export interface ShortcutAdapter {
  register(accelerator: string, callback: () => void): boolean
  unregister(accelerator: string): void
}

export interface ShortcutStatus {
  state: ShortcutState
  error?: string
}

/** 固定全局快捷键开关（ADR-0028）：注册失败不崩溃、不伪造成功；退出注销。 */
export class ShortcutController {
  private status: ShortcutStatus = { state: 'disabled' }

  constructor(
    private readonly adapter: ShortcutAdapter,
    private readonly onToggle: () => void,
  ) {}

  apply(enabled: boolean): ShortcutStatus {
    try {
      this.adapter.unregister(GLOBAL_SHORTCUT_ACCELERATOR)
    } catch {
      // 未注册时注销失败可忽略
    }
    if (!enabled) {
      this.status = { state: 'disabled' }
      return this.getStatus()
    }
    try {
      const registered = this.adapter.register(GLOBAL_SHORTCUT_ACCELERATOR, this.onToggle)
      this.status = registered
        ? { state: 'registered' }
        : { state: 'failed', error: '全局快捷键注册失败，可能被其他应用占用' }
    } catch {
      this.status = { state: 'failed', error: '全局快捷键注册失败，可能被其他应用占用' }
    }
    return this.getStatus()
  }

  getStatus(): ShortcutStatus {
    return { ...this.status }
  }

  dispose(): void {
    try {
      this.adapter.unregister(GLOBAL_SHORTCUT_ACCELERATOR)
    } catch {
      // 退出清理尽力而为
    }
    this.status = { state: 'disabled' }
  }
}
