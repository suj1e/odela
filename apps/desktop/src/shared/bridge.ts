import type {
  AnswerInput,
  AnswerResult,
  Bot,
  BotSuggestion,
  CreateBotInput,
  DaemonConfig,
  DaemonEvent,
  ListMessagesInput,
  Message,
  SendToBotInput,
  SendToBotResult,
  SuggestBotInput,
} from './protocol'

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

export type BridgeEvent =
  | { type: 'daemon-event'; event: DaemonEvent }
  | { type: 'connection'; status: DaemonConnectionState }

export const IPC_CHANNELS = {
  desktopInfo: 'odela:desktop-info',
  connectionStatus: 'odela:connection-status',
  reconnect: 'odela:reconnect',
  configGet: 'odela:config-get',
  botsList: 'odela:bots-list',
  botsSuggest: 'odela:bots-suggest',
  botsCreate: 'odela:bots-create',
  botsDelete: 'odela:bots-delete',
  messagesList: 'odela:messages-list',
  messagesSendToBot: 'odela:messages-send-to-bot',
  messagesAnswer: 'odela:messages-answer',
  bridgeEvent: 'odela:bridge-event',
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]

/** preload 暴露给 renderer 的唯一窄接口（window.odela）。 */
export interface OdelaBridge {
  desktopInfo(): Promise<DesktopInfo>
  connectionStatus(): Promise<DaemonConnectionState>
  reconnect(): Promise<IpcResult<null>>
  config: {
    get(): Promise<IpcResult<DaemonConfig>>
  }
  bots: {
    list(): Promise<IpcResult<Bot[]>>
    suggest(input: SuggestBotInput): Promise<IpcResult<BotSuggestion>>
    create(input: CreateBotInput): Promise<IpcResult<Bot>>
    delete(id: string): Promise<IpcResult<null>>
  }
  messages: {
    list(input: ListMessagesInput): Promise<IpcResult<Message[]>>
    sendToBot(input: SendToBotInput): Promise<IpcResult<SendToBotResult>>
    answer(input: AnswerInput): Promise<IpcResult<AnswerResult>>
  }
  subscribe(listener: (event: BridgeEvent) => void): () => void
}
