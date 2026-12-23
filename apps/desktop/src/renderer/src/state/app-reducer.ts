import type { DaemonConnectionState } from '@shared/bridge'
import type { Bot, BotStatus, DaemonConfig, Message } from '@shared/protocol'

export interface AppState {
  connection: DaemonConnectionState
  loaded: boolean
  loading: boolean
  loadError: string | null
  bots: Bot[]
  selectedBotId: string | null
  messages: Record<string, Message[]>
  messagesLoading: Record<string, boolean>
  messageLoadErrors: Record<string, string | null>
  config: DaemonConfig | null
  configLoading: boolean
  configError: string | null
}

export const initialAppState: AppState = {
  connection: { state: 'connecting' },
  loaded: false,
  loading: true,
  loadError: null,
  bots: [],
  selectedBotId: null,
  messages: {},
  messagesLoading: {},
  messageLoadErrors: {},
  config: null,
  configLoading: false,
  configError: null,
}

export type AppAction =
  | { type: 'connection/changed'; connection: DaemonConnectionState }
  | { type: 'load/started' }
  | { type: 'load/succeeded'; bots: Bot[] }
  | { type: 'load/failed'; error: string }
  | { type: 'messages/loading'; botId: string }
  | { type: 'messages/loaded'; botId: string; messages: Message[] }
  | { type: 'messages/failed'; botId: string; error: string }
  | { type: 'bot/selected'; botId: string | null }
  | { type: 'bot/created'; bot: Bot }
  | { type: 'bot/deleted'; botId: string }
  | { type: 'bot/status'; botId: string; status: BotStatus | null }
  | { type: 'message/received'; botId: string; message: Message; questionId?: string }
  | { type: 'question/updated'; botId: string; question: Message }
  | { type: 'config/loading' }
  | { type: 'config/loaded'; config: DaemonConfig }
  | { type: 'config/failed'; error: string }

function withLastMessage(bots: Bot[], botId: string, message: Message): Bot[] {
  return bots.map((bot) => (bot.id === botId ? { ...bot, last_message: message } : bot))
}

function recordMessage(state: AppState, botId: string, message: Message, questionId?: string): AppState {
  const current = state.messages[botId] ?? []
  if (current.some((item) => item.id === message.id)) return state
  let next = [...current, message]
  const bots = withLastMessage(state.bots, botId, message)
  if (questionId) {
    next = next.map((item) =>
      item.id === questionId && item.kind === 'question' ? { ...item, answered: true } : item,
    )
  }
  return {
    ...state,
    bots,
    messages: { ...state.messages, [botId]: next },
  }
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'connection/changed':
      return { ...state, connection: action.connection }
    case 'load/started':
      return { ...state, loading: true, loadError: null }
    case 'load/succeeded': {
      const ids = new Set(action.bots.map((bot) => bot.id))
      const messages: Record<string, Message[]> = {}
      const messagesLoading: Record<string, boolean> = {}
      const messageLoadErrors: Record<string, string | null> = {}
      for (const [id, list] of Object.entries(state.messages)) if (ids.has(id)) messages[id] = list
      for (const [id, value] of Object.entries(state.messagesLoading)) {
        if (ids.has(id)) messagesLoading[id] = value
      }
      for (const [id, value] of Object.entries(state.messageLoadErrors)) {
        if (ids.has(id)) messageLoadErrors[id] = value
      }
      const selected =
        state.selectedBotId && ids.has(state.selectedBotId)
          ? state.selectedBotId
          : (action.bots[0]?.id ?? null)
      return {
        ...state,
        loaded: true,
        loading: false,
        loadError: null,
        bots: action.bots,
        selectedBotId: selected,
        messages,
        messagesLoading,
        messageLoadErrors,
      }
    }
    case 'load/failed':
      return { ...state, loading: false, loadError: action.error }
    case 'messages/loading':
      if (!state.bots.some((bot) => bot.id === action.botId)) return state
      return {
        ...state,
        messagesLoading: { ...state.messagesLoading, [action.botId]: true },
        messageLoadErrors: { ...state.messageLoadErrors, [action.botId]: null },
      }
    case 'messages/loaded': {
      const messages = { ...state.messages, [action.botId]: action.messages }
      const last = action.messages[action.messages.length - 1]
      const bots = state.bots.map((bot) =>
        bot.id === action.botId ? { ...bot, last_message: last ?? null } : bot,
      )
      return {
        ...state,
        bots,
        messages,
        messagesLoading: { ...state.messagesLoading, [action.botId]: false },
        messageLoadErrors: { ...state.messageLoadErrors, [action.botId]: null },
      }
    }
    case 'messages/failed':
      return {
        ...state,
        messagesLoading: { ...state.messagesLoading, [action.botId]: false },
        messageLoadErrors: { ...state.messageLoadErrors, [action.botId]: action.error },
      }
    case 'bot/selected':
      if (action.botId !== null && !state.bots.some((bot) => bot.id === action.botId)) return state
      return { ...state, selectedBotId: action.botId }
    case 'bot/created': {
      const exists = state.bots.some((bot) => bot.id === action.bot.id)
      const bots = exists
        ? state.bots.map((bot) => (bot.id === action.bot.id ? action.bot : bot))
        : [...state.bots, action.bot]
      return {
        ...state,
        bots,
        selectedBotId: state.selectedBotId ?? action.bot.id,
      }
    }
    case 'bot/deleted': {
      const index = state.bots.findIndex((bot) => bot.id === action.botId)
      if (index === -1) return state
      const bots = state.bots.filter((bot) => bot.id !== action.botId)
      const messages = { ...state.messages }
      delete messages[action.botId]
      const messagesLoading = { ...state.messagesLoading }
      delete messagesLoading[action.botId]
      const messageLoadErrors = { ...state.messageLoadErrors }
      delete messageLoadErrors[action.botId]
      let selectedBotId = state.selectedBotId
      if (selectedBotId === action.botId) {
        selectedBotId = bots[Math.min(index, bots.length - 1)]?.id ?? null
      }
      return { ...state, bots, messages, messagesLoading, messageLoadErrors, selectedBotId }
    }
    case 'bot/status':
      return {
        ...state,
        bots: state.bots.map((bot) =>
          bot.id === action.botId ? { ...bot, status: action.status } : bot,
        ),
      }
    case 'message/received':
      if (!state.bots.some((bot) => bot.id === action.botId)) return state
      return recordMessage(state, action.botId, action.message, action.questionId)
    case 'question/updated': {
      const current = state.messages[action.botId]
      if (!current) return state
      return {
        ...state,
        messages: {
          ...state.messages,
          [action.botId]: current.map((item) =>
            item.id === action.question.id ? action.question : item,
          ),
        },
      }
    }
    case 'config/loading':
      return { ...state, configLoading: true, configError: null }
    case 'config/loaded':
      return { ...state, config: action.config, configLoading: false, configError: null }
    case 'config/failed':
      return { ...state, configLoading: false, configError: action.error }
    default:
      return state
  }
}
