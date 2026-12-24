import type {
  AnswerInput,
  AnswerResult,
  Attachment,
  Bot,
  BotSuggestion,
  CreateBotInput,
  DaemonConfig,
  DaemonEvent,
  ListMessagesInput,
  MarkReadInput,
  MarkReadResult,
  Message,
  SearchInput,
  SearchResult,
  SendToBotInput,
  SendToBotResult,
  SuggestBotInput,
  UpdateBotInput,
  ContextInput,
} from './protocol'
import type { HerdrIntegrationStatus } from './herdr'
import type { Preferences, PreferencesPatch } from './preferences'
import type { UpdaterState } from './updater'

export interface IpcError {
  code?: number
  kind?: string
  message: string
}

export type IpcResult<T> = { ok: true; value: T } | { ok: false; error: IpcError }

export type ConnectionPhase = 'connecting' | 'connected' | 'reconnecting' | 'disconnected'

export interface DaemonConnectionState {
  state: ConnectionPhase
  error?: string
}

export interface DesktopInfo {
  version: string
  platform: string
}

export interface DesktopCapabilities {
  trayAvailable: boolean
  notificationsSupported: boolean
  notificationsError?: string
  shortcutState: 'registered' | 'disabled' | 'failed'
  shortcutError?: string
  herdrStatus: HerdrIntegrationStatus
}

export interface UiReportState {
  selectedBotId: string | null
  unreadTotal: number
}

export type BridgeEvent =
  | { type: 'daemon-event'; event: DaemonEvent }
  | { type: 'connection'; status: DaemonConnectionState }
  | { type: 'updater-state'; state: UpdaterState }
  | { type: 'navigate'; botId?: string; messageId?: string }
  | { type: 'open-settings' }
  | { type: 'herdr-status'; status: HerdrIntegrationStatus }

export const IPC_CHANNELS = {
  desktopInfo: 'odela:desktop-info',
  desktopCapabilities: 'odela:desktop-capabilities',
  openNotificationSettings: 'odela:open-notification-settings',
  connectionStatus: 'odela:connection-status',
  reconnect: 'odela:reconnect',
  configGet: 'odela:config-get',
  preferencesGet: 'odela:preferences-get',
  preferencesUpdate: 'odela:preferences-update',
  uiReportState: 'odela:ui-report-state',
  botsList: 'odela:bots-list',
  botsSuggest: 'odela:bots-suggest',
  botsCreate: 'odela:bots-create',
  botsUpdate: 'odela:bots-update',
  botsDelete: 'odela:bots-delete',
  messagesList: 'odela:messages-list',
  messagesSendToBot: 'odela:messages-send-to-bot',
  messagesAnswer: 'odela:messages-answer',
  messagesMarkRead: 'odela:messages-mark-read',
  messagesContext: 'odela:messages-context',
  searchQuery: 'odela:search-query',
  attachmentsPick: 'odela:attachments-pick',
  attachmentsDiscard: 'odela:attachments-discard',
  attachmentsOpen: 'odela:attachments-open',
  attachmentsReveal: 'odela:attachments-reveal',
  updaterGetState: 'updater:get-state',
  updaterCheck: 'updater:check',
  updaterDownload: 'updater:download',
  updaterInstall: 'updater:install',
  updaterOpenDownloadPage: 'updater:open-download-page',
  bridgeEvent: 'odela:bridge-event',
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]

export interface PickAttachmentsInput {
  botId: string
  maxCount: number
}

export interface OpenAttachmentInput {
  botId: string
  attachmentId: string
  name: string
}

/** preload 暴露给 renderer 的唯一窄接口（window.odela）。 */
export interface OdelaBridge {
  desktopInfo(): Promise<DesktopInfo>
  desktopCapabilities(): Promise<DesktopCapabilities>
  openNotificationSettings(): Promise<IpcResult<null>>
  connectionStatus(): Promise<DaemonConnectionState>
  reconnect(): Promise<IpcResult<null>>
  uiReportState(state: UiReportState): void
  preferences: {
    get(): Promise<IpcResult<Preferences>>
    update(patch: PreferencesPatch): Promise<IpcResult<Preferences>>
  }
  config: {
    get(): Promise<IpcResult<DaemonConfig>>
  }
  bots: {
    list(): Promise<IpcResult<Bot[]>>
    suggest(input: SuggestBotInput): Promise<IpcResult<BotSuggestion>>
    create(input: CreateBotInput): Promise<IpcResult<Bot>>
    update(input: UpdateBotInput): Promise<IpcResult<Bot>>
    delete(id: string): Promise<IpcResult<null>>
  }
  messages: {
    list(input: ListMessagesInput): Promise<IpcResult<Message[]>>
    sendToBot(input: SendToBotInput): Promise<IpcResult<SendToBotResult>>
    answer(input: AnswerInput): Promise<IpcResult<AnswerResult>>
    markRead(input: MarkReadInput): Promise<IpcResult<MarkReadResult>>
    context(input: ContextInput): Promise<IpcResult<Message[]>>
  }
  search: {
    query(input: SearchInput): Promise<IpcResult<SearchResult>>
  }
  attachments: {
    pick(input: PickAttachmentsInput): Promise<IpcResult<Attachment[]>>
    discard(input: { botId: string; attachmentId: string }): Promise<IpcResult<null>>
    open(input: OpenAttachmentInput): Promise<IpcResult<null>>
    reveal(input: OpenAttachmentInput): Promise<IpcResult<null>>
  }
  updater: {
    getState(): Promise<IpcResult<UpdaterState>>
    check(): Promise<IpcResult<UpdaterState>>
    download(): Promise<IpcResult<UpdaterState>>
    install(): Promise<IpcResult<null>>
    openDownloadPage(): Promise<IpcResult<null>>
  }
  subscribe(listener: (event: BridgeEvent) => void): () => void
}
