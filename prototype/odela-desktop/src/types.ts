export type Role = 'user' | 'bot'
export type MessageKind = 'text' | 'question'

export interface Bot {
  id: string
  name: string
  color: string
  createdAt: number
}

export interface Message {
  id: string
  botId: string
  role: Role
  kind: MessageKind
  text: string
  ts: number
  /** Only for kind === 'question' */
  options?: string[]
  answered?: boolean
}

export interface BotFlow {
  /** Number of user-initiated turns (inline question answers don't count). */
  turn: number
}

export interface AppState {
  version: 1
  bots: Bot[]
  messages: Record<string, Message[]>
  flow: Record<string, BotFlow>
  selectedBotId: string | null
}
