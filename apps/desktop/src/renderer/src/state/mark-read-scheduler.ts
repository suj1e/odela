import type { MarkReadResult } from '@shared/protocol'
import type { AppState } from './app-reducer'

export interface MarkReadSchedulerDeps {
  getState: () => AppState
  markRead: (botId: string) => Promise<MarkReadResult>
  onResult: (result: MarkReadResult) => void
}

/** 选中/查看 Bot 时的 markRead 防抖 + 单飞（ADR-0028）。 */
export class MarkReadScheduler {
  private focused = typeof document === 'undefined' ? true : document.hasFocus()
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly inFlight = new Set<string>()

  constructor(private readonly deps: MarkReadSchedulerDeps) {}

  setFocused(focused: boolean): void {
    this.focused = focused
    if (focused) {
      const selected = this.deps.getState().selectedBotId
      if (selected) this.schedule(selected)
    }
  }

  cancel(botId: string): void {
    const timer = this.timers.get(botId)
    if (timer) clearTimeout(timer)
    this.timers.delete(botId)
  }

  schedule(botId: string, delayMs = 200): void {
    if (!this.focused) return
    const state = this.deps.getState()
    if (state.selectedBotId !== botId) return
    const bot = state.bots.find((item) => item.id === botId)
    if (!bot || bot.unread_count <= 0) return
    this.cancel(botId)
    this.timers.set(
      botId,
      setTimeout(() => {
        this.timers.delete(botId)
        void this.flush(botId)
      }, delayMs),
    )
  }

  private async flush(botId: string): Promise<void> {
    if (this.inFlight.has(botId)) return
    if (this.deps.getState().selectedBotId !== botId) return
    this.inFlight.add(botId)
    try {
      const result = await this.deps.markRead(botId)
      this.deps.onResult(result)
    } catch {
      // 失败留给下次事件/焦点变化重试
    } finally {
      this.inFlight.delete(botId)
    }
  }

  dispose(): void {
    for (const timer of this.timers.values()) clearTimeout(timer)
    this.timers.clear()
    this.inFlight.clear()
  }
}
