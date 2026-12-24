import type { BridgeEvent, DaemonConnectionState, DesktopInfo } from '@shared/bridge'
import type {
  Attachment,
  Bot,
  BotSuggestion,
  CreateBotInput,
  UpdateBotInput,
} from '@shared/protocol'
import type { Preferences, PreferencesPatch } from '@shared/preferences'
import type { UpdaterState } from '@shared/updater'
import type { OpenAttachmentInput } from '@shared/bridge'
import { describeBridgeError, type DesktopBridge } from '@/bridge/desktop-bridge'
import { appReducer, initialAppState, type AppAction, type AppState } from './app-reducer'
import { DaemonSlice, type AnswerOutcome, type DeleteOutcome } from './daemon-slice'
import { DesktopSettingsSlice } from './desktop-settings-slice'
import { MarkReadScheduler } from './mark-read-scheduler'
import { SearchSlice } from './search-slice'
import { selectedBot, totalUnread } from './selectors'

export type { AnswerOutcome, DeleteOutcome }

/** 轻量外部 store（useSyncExternalStore）：daemon/主进程数据与本地 UI 状态。 */
export class AppStore {
  private state: AppState = initialAppState
  private listeners = new Set<() => void>()
  private unsubscribeBridge: (() => void) | null = null
  private started = false
  private lastReported = ''
  private readonly markRead: MarkReadScheduler
  private readonly settings: DesktopSettingsSlice
  private readonly searchSlice: SearchSlice
  private readonly daemon: DaemonSlice

  constructor(private readonly bridge: DesktopBridge) {
    this.markRead = new MarkReadScheduler({
      getState: () => this.state,
      markRead: (botId) => this.bridge.markRead({ botId }),
      onResult: (result) =>
        this.dispatch({
          type: 'bot/unread',
          botId: result.botId,
          unreadCount: result.unread_count,
          lastReadMessageId: result.last_read_message_id,
        }),
    })
    this.settings = new DesktopSettingsSlice(
      this.bridge,
      () => this.state,
      (action) => this.dispatch(action),
    )
    this.daemon = new DaemonSlice(
      this.bridge,
      () => this.state,
      (action) => this.dispatch(action),
      this.markRead,
    )
    this.searchSlice = new SearchSlice(
      this.bridge,
      () => this.state,
      (action) => this.dispatch(action),
      (botId) => this.markRead.schedule(botId),
    )
  }

  getSnapshot = (): AppState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private dispatch(action: AppAction): void {
    const next = appReducer(this.state, action)
    if (next === this.state) return
    this.state = next
    for (const listener of this.listeners) listener()
    this.reportUiState()
  }

  private reportUiState(): void {
    const report = {
      selectedBotId: this.state.selectedBotId,
      unreadTotal: totalUnread(this.state.bots),
    }
    const key = `${report.selectedBotId}|${report.unreadTotal}`
    if (key === this.lastReported) return
    this.lastReported = key
    try {
      this.bridge.uiReportState(report)
    } catch {
      // bridge 不可用时忽略
    }
  }

  start = (): void => {
    if (this.started) return
    this.started = true
    this.unsubscribeBridge = this.bridge.subscribe((event) => this.onBridgeEvent(event))
    void this.settings.loadPreferences()
    void this.settings.loadCapabilities()
    void this.settings.loadUpdaterState()
    void this.bridge
      .connectionStatus()
      .then((status) => this.applyConnection(status))
      .catch((error: unknown) => {
        const message = describeBridgeError(error)
        this.dispatch({ type: 'connection/changed', connection: { state: 'disconnected', error: message } })
        this.dispatch({ type: 'load/failed', error: message })
      })
  }

  stop = (): void => {
    this.started = false
    this.unsubscribeBridge?.()
    this.unsubscribeBridge = null
    this.markRead.dispose()
  }

  private onBridgeEvent(event: BridgeEvent): void {
    if (event.type === 'connection') {
      this.applyConnection(event.status)
      return
    }
    if (event.type === 'updater-state') {
      this.dispatch({ type: 'updater/state', state: event.state })
      return
    }
    if (event.type === 'open-settings') {
      this.dispatch({ type: 'ui/openSettings' })
      return
    }
    if (event.type === 'herdr-status') {
      this.dispatch({ type: 'herdr/status', status: event.status })
      return
    }
    if (event.type === 'navigate') {
      this.handleNavigate(event.botId, event.messageId)
      return
    }
    this.daemon.handleDaemonEvent(event.event)
  }

  private applyConnection(status: DaemonConnectionState): void {
    const previous = this.state.connection.state
    this.dispatch({ type: 'connection/changed', connection: status })
    if (status.state === 'connected') {
      void this.settings.loadCapabilities()
      if (previous !== 'connected' || !this.state.loaded) void this.daemon.refreshAll()
    } else if (status.state === 'reconnecting' || status.state === 'disconnected') {
      if (!this.state.loaded) {
        this.dispatch({ type: 'load/failed', error: status.error ?? '无法连接 odela daemon' })
      }
    }
  }

  private handleNavigate(botId?: string, messageId?: string): void {
    if (!botId) return
    const bot = this.state.bots.find((item) => item.id === botId || item.name === botId)
    if (!bot) {
      void this.daemon.refreshAll()
      return
    }
    this.markRead.setFocused(true)
    this.daemon.selectBot(bot.id)
    if (messageId) void this.searchSlice.jumpToMessage(bot.id, messageId)
    else this.markRead.schedule(bot.id)
  }

  setWindowFocus = (focused: boolean): void => {
    this.markRead.setFocused(focused)
  }

  refreshAll = (): Promise<void> => this.daemon.refreshAll()
  refreshMessages = (botId: string): Promise<void> => this.daemon.refreshMessages(botId)
  selectBot = (botId: string): void => this.daemon.selectBot(botId)
  sendMessage = (botId: string, text: string, attachmentIds: string[] = []): Promise<void> =>
    this.daemon.sendMessage(botId, text, attachmentIds)
  answerQuestion = (
    botId: string,
    messageId: string,
    text: string,
    attachmentIds: string[] = [],
  ): Promise<AnswerOutcome> => this.daemon.answerQuestion(botId, messageId, text, attachmentIds)
  createBot = (input: CreateBotInput): Promise<Bot> => this.daemon.createBot(input)
  updateBot = (input: UpdateBotInput): Promise<Bot> => this.daemon.updateBot(input)
  deleteBot = (id: string): Promise<DeleteOutcome> => this.daemon.deleteBot(id)
  suggestBot = (input: Parameters<DaemonSlice['suggestBot']>[0]): Promise<BotSuggestion> =>
    this.daemon.suggestBot(input)
  reconnect = (): Promise<void> => this.daemon.reconnect()
  pickAttachments = (botId: string, maxCount: number): Promise<Attachment[]> =>
    this.daemon.pickAttachments(botId, maxCount)
  discardAttachment = (botId: string, attachmentId: string): Promise<void> =>
    this.daemon.discardAttachment(botId, attachmentId)
  openAttachment = (input: OpenAttachmentInput): Promise<void> => this.daemon.openAttachment(input)
  revealAttachment = (input: OpenAttachmentInput): Promise<void> => this.daemon.revealAttachment(input)

  clearHighlight = (): void => {
    this.dispatch({ type: 'highlight/clear' })
  }

  loadConfig = (force = false): Promise<void> => this.settings.loadConfig(force)
  desktopInfo = (): Promise<DesktopInfo> => this.settings.desktopInfo()
  loadPreferences = (): Promise<void> => this.settings.loadPreferences()
  updatePreferences = (patch: PreferencesPatch): Promise<Preferences> =>
    this.settings.updatePreferences(patch)
  loadCapabilities = (): Promise<void> => this.settings.loadCapabilities()
  openNotificationSettings = (): Promise<void> => this.settings.openNotificationSettings()
  loadUpdaterState = (): Promise<void> => this.settings.loadUpdaterState()
  updaterCheck = (): Promise<UpdaterState> => this.settings.updaterCheck()
  updaterDownload = (): Promise<UpdaterState> => this.settings.updaterDownload()
  updaterInstall = (): Promise<void> => this.settings.updaterInstall()
  updaterOpenDownloadPage = (): Promise<void> => this.settings.updaterOpenDownloadPage()
  search = (query: string): Promise<void> => this.searchSlice.search(query)
  clearSearch = (): void => this.searchSlice.clear()
  jumpToMessage = (botId: string, messageId: string): Promise<boolean> =>
    this.searchSlice.jumpToMessage(botId, messageId)
  retryJump = (): Promise<boolean> => this.searchSlice.retryJump()
  getSelectedBotName = (): string | null => selectedBot(this.state)?.name ?? null
}
