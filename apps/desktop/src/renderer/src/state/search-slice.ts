import type { ContextInput, Message, SearchInput, SearchResult } from '@shared/protocol'
import { describeBridgeError, type DesktopBridge } from '@/bridge/desktop-bridge'
import type { AppAction, AppState } from './app-reducer'

/** 侧栏搜索与消息定位（search.query / messages.context）。 */
export class SearchSlice {
  private generation = 0

  constructor(
    private readonly bridge: DesktopBridge,
    private readonly getState: () => AppState,
    private readonly dispatch: (action: AppAction) => void,
    private readonly scheduleMarkRead: (botId: string) => void,
  ) {}

  async search(query: string): Promise<void> {
    const trimmed = query.trim()
    const generation = ++this.generation
    if (!trimmed) {
      this.dispatch({ type: 'search/cleared' })
      return
    }
    this.dispatch({ type: 'search/started', query: trimmed })
    try {
      const input: SearchInput = { query: trimmed }
      const result: SearchResult = await this.bridge.searchQuery(input)
      if (generation !== this.generation) return
      this.dispatch({ type: 'search/loaded', query: trimmed, result })
    } catch (error) {
      if (generation !== this.generation) return
      this.dispatch({ type: 'search/failed', query: trimmed, error: describeBridgeError(error) })
    }
  }

  clear(): void {
    this.generation += 1
    this.dispatch({ type: 'search/cleared' })
  }

  async jumpToMessage(botId: string, messageId: string): Promise<boolean> {
    this.dispatch({ type: 'search/jumpStarted', botId, messageId })
    try {
      const input: ContextInput = { botId, messageId }
      const messages: Message[] = await this.bridge.context(input)
      this.dispatch({ type: 'search/jumpSucceeded', botId, messageId, messages })
      this.scheduleMarkRead(botId)
      return true
    } catch (error) {
      this.dispatch({ type: 'search/jumpFailed', error: describeBridgeError(error) })
      return false
    }
  }

  async retryJump(): Promise<boolean> {
    const pending = this.getState().search.pendingJump
    if (!pending) return false
    return this.jumpToMessage(pending.botId, pending.messageId)
  }
}
